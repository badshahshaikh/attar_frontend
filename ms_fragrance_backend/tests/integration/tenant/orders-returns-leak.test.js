import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from 'pg';
import { testDbConfig } from './test-db.js';
import { createCustomerOrderRepository } from '../../../src/modules/customer/customer-order.repository.js';
import { createReturnsRepository } from '../../../src/modules/returns/returns.repository.js';
import { runWithStore } from '../../../src/shared/database/tenant-context.js';

// P0-07 leak test: fake store 9 product/order/return seeded in a rolled-back
// transaction must be invisible to store-1 order/return calls; the Razorpay
// webhook lookup must resolve the store FROM THE ORDER (works under any ALS
// context, order carries its store_id). NOTE: same order_number across
// stores still collides on the global unique until migration 012 (P0-11).
//
// Runs ONLY against an operator-named disposable test database:
//   $env:MT3_TEST_DATABASE_URL = 'postgres://USER:PASS@HOST:5432/TEST_DB'
//   node --test tests/integration/tenant/orders-returns-leak.test.js
// Requires migrations 001-010 applied there. Skipped otherwise.

test('order/return repositories never cross stores; webhook resolves store from order (rolled-back tx)', { skip: !process.env.MT3_TEST_DATABASE_URL }, async () => {
    const client = new Client(testDbConfig());
    await client.connect();
    try {
        await client.query('BEGIN');
        const query = (text, values) => client.query(text, values);
        const tx = async (cb) => cb(client);
        const orders = createCustomerOrderRepository({ query, withTransaction: tx });
        const returns = createReturnsRepository({ query, withTransaction: tx });
        const asStore = (id, fn) => runWithStore({ id, slug: `store-${id}` }, fn);

        const store9 = Number((await client.query(
            `INSERT INTO public.stores (slug, name) VALUES ('zz-leak-probe-9', 'Leak Probe 9') RETURNING id`
        )).rows[0].id);
        const prod9 = (await client.query(
            `INSERT INTO public.products (name, sku, slug, brand, price, stock_quantity, store_id)
             VALUES ('ZZ Leak Product 9', 'ZZLEAK9', 'zz-leak-product-9', 'ZZ Brand', 100, 5, $1) RETURNING id`, [store9]
        )).rows[0].id;
        const order9 = (await client.query(
            `INSERT INTO public.orders (order_number, status, subtotal, total, contact_name, contact_phone, shipping_address, razorpay_order_id, store_id)
             VALUES ('ZZLEAK9', 'placed', 100, 100, 'ZZ Nine', '9000000009', '{}'::jsonb, 'order_zz9', $1) RETURNING id`, [store9]
        )).rows[0].id;
        const item9 = (await client.query(
            `INSERT INTO public.order_items (order_id, product_id, product_name, quantity, unit_price, line_total, store_id)
             VALUES ($1, $2, 'ZZ Leak Product 9', 1, 100, 100, $3) RETURNING id`, [order9, prod9, store9]
        )).rows[0].id;
        const return9 = (await client.query(
            `INSERT INTO public.returns (return_number, order_id, customer_reason, store_id)
             VALUES ('ZZRMA9', $1, 'probe', $2) RETURNING id`, [order9, store9]
        )).rows[0].id;

        // Store 1 cannot see or touch store 9 orders/returns/products.
        assert.equal(await asStore(1, () => orders.findByOrderNumber(null, 'ZZLEAK9')), null);
        assert.equal(await asStore(1, () => orders.findByIdAdmin(order9)), null);
        assert.equal((await asStore(1, () => orders.findAllAdmin({ search: 'ZZLEAK9' }))).total, 0);
        // Parenthesize the await: `await promise.length` reads .length off the
        // promise (undefined) — the repository correctly returns [] (test bug).
        assert.equal((await asStore(1, () => orders.findProductsByIds([prod9]))).length, 0);
        assert.equal(await asStore(1, () => returns.findByIdAdmin(return9)), null);
        assert.equal(await asStore(1, () => returns.findOrderForEligibility(order9)), null);
        assert.equal(await asStore(1, () => returns.stampDeliveredAt(order9, new Date().toISOString())), null);
        await assert.rejects(
            asStore(1, () => orders.create(null, {
                orderNumber: 'ZZTRY1', address: {}, contactName: 'ZZ', contactPhone: '9000000001', notes: null,
                source: 'web', lines: [{ productId: prod9, quantity: 1, productName: 'ZZ Leak Product 9', size: null, unitPrice: 100, lineTotal: 100, variantId: null, variantSnapshot: {} }],
                subtotal: 100, shipping: 0, total: 100,
            })),
            /no longer exists/
        );

        // Webhook: lookup by razorpay_order_id resolves store FROM THE ORDER,
        // even under a different ALS context; markPaid scoped to that store.
        const webhookOrder = await asStore(1, () => orders.findByRazorpayOrderId('order_zz9'));
        assert.equal(Number(webhookOrder.store_id), store9);
        const paid = await asStore(1, () => orders.markPaid({
            orderId: webhookOrder.id, razorpayOrderId: 'order_zz9', razorpayPaymentId: 'pay_zz9', storeId: webhookOrder.store_id,
        }));
        assert.equal(paid.payment_status, 'paid');

        // Store 9 sees its own rows; intact after store-1 attempts.
        assert.equal((await asStore(store9, () => orders.findByOrderNumber(null, 'ZZLEAK9'))).id, order9);
        assert.equal((await asStore(store9, () => returns.findByIdAdmin(return9))).id, return9);
        const intact = await client.query(`SELECT store_id FROM public.orders WHERE id = $1`, [order9]);
        assert.equal(Number(intact.rows[0].store_id), store9);
        const itemIntact = await client.query(`SELECT product_name FROM public.order_items WHERE id = $1`, [item9]);
        assert.equal(itemIntact.rows[0].product_name, 'ZZ Leak Product 9');
    } finally {
        await client.query('ROLLBACK').catch(() => {});
        await client.end();
    }
});
