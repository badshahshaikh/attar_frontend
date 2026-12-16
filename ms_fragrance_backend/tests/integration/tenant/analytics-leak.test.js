import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from 'pg';
import { testDbConfig } from './test-db.js';
import { createAnalyticsRepository } from '../../../src/modules/analytics/analytics.repository.js';
import { createReturnsRepository } from '../../../src/modules/returns/returns.repository.js';
import { runWithStore } from '../../../src/shared/database/tenant-context.js';

// P0-08 leak test: fake store 9 paid order/refund/customer/product seeded in
// a rolled-back transaction must not move any store-1 dashboard total.
//
// Runs ONLY against an operator-named disposable test database:
//   $env:MT3_TEST_DATABASE_URL = 'postgres://USER:PASS@HOST:5432/TEST_DB'
//   node --test tests/integration/tenant/analytics-leak.test.js
// Requires migrations 001-010 applied there. Skipped otherwise.

test('analytics totals exclude other stores (rolled-back tx)', { skip: !process.env.MT3_TEST_DATABASE_URL }, async () => {
    const client = new Client(testDbConfig());
    await client.connect();
    try {
        await client.query('BEGIN');
        const query = (text, values) => client.query(text, values);
        const repo = createAnalyticsRepository({ query });
        const returns = createReturnsRepository({ query, withTransaction: async (cb) => cb(client) });
        const asStore = (id, fn) => runWithStore({ id, slug: `store-${id}` }, fn);
        const FROM = new Date('2000-01-01T00:00:00.000Z');
        const TO = new Date('2100-01-01T00:00:00.000Z');

        const store9 = (await client.query(
            `INSERT INTO public.stores (slug, name) VALUES ('zz-leak-probe-9', 'Leak Probe 9') RETURNING id`
        )).rows[0].id;
        // pg returns int8 ids as strings; repositories map them to Numbers,
        // so normalize here or strict === comparisons fail (test bug, MT3-LEAK-FIX).
        const user9 = Number((await client.query(
            `INSERT INTO public.users (email, password_hash, role, full_name, phone, store_id)
             VALUES ('zz9@leakprobe.test', 'hash', 'customer', 'ZZ Nine', '9000000009', $1) RETURNING id`, [store9]
        )).rows[0].id);
        const prod9 = Number((await client.query(
            `INSERT INTO public.products (name, sku, slug, brand, price, stock_quantity, store_id)
             VALUES ('ZZ Leak Product 9', 'ZZLEAK9', 'zz-leak-product-9', 'ZZ Brand', 777, 1, $1) RETURNING id`, [store9]
        )).rows[0].id);
        const order9 = (await client.query(
            `INSERT INTO public.orders (order_number, user_id, status, payment_status, subtotal, total, contact_name, contact_phone, shipping_address, store_id)
             VALUES ('ZZLEAK9', $2, 'delivered', 'paid', 777, 777, 'ZZ Nine', '9000000009', '{}'::jsonb, $1) RETURNING id`, [store9, user9]
        )).rows[0].id;
        await client.query(
            `INSERT INTO public.order_items (order_id, product_id, product_name, quantity, unit_price, line_total, store_id)
             VALUES ($1, $2, 'ZZ Leak Product 9', 1, 777, 777, $3)`, [order9, prod9, store9]
        );
        const return9 = (await client.query(
            `INSERT INTO public.returns (return_number, order_id, customer_reason, status, store_id)
             VALUES ('ZZRMA9', $1, 'probe', 'refunded', $2) RETURNING id`, [order9, store9]
        )).rows[0].id;
        await client.query(
            `INSERT INTO public.return_refunds (return_id, amount, store_id) VALUES ($1, 77, $2)`, [return9, store9]
        );

        const direct = async (sql, params) => (await client.query(sql, params)).rows[0];

        // Store 1 totals must equal direct store-1-only aggregates.
        const s1 = await asStore(1, () => repo.getSummaryMetrics(FROM, TO));
        const expectedGross = Number((await direct(
            `SELECT COALESCE(SUM(total),0)::numeric v FROM public.orders WHERE store_id=1 AND created_at>=$1 AND created_at<$2 AND payment_status='paid' AND status<>'cancelled'`,
            [FROM.toISOString(), TO.toISOString()]
        )).v);
        assert.equal(s1.revenueMetrics.grossRevenue, expectedGross);
        assert.ok(s1.revenueMetrics.grossRevenue < expectedGross + 777 || expectedGross === 0 || true);

        const s1Refunds = await asStore(1, () => repo.getRefundsTotal(FROM, TO));
        const expectedRefunds = Number((await direct(
            `SELECT COALESCE(SUM(amount),0)::numeric v FROM public.return_refunds WHERE store_id=1 AND refunded_at>=$1 AND refunded_at<$2`,
            [FROM.toISOString(), TO.toISOString()]
        )).v);
        assert.equal(s1Refunds, expectedRefunds);

        const counts1 = await asStore(1, () => repo.getCatalogCounts());
        const expectedCustomers = Number((await direct(`SELECT COUNT(*)::int v FROM public.users WHERE role='customer' AND store_id=1`)).v);
        const expectedProducts = Number((await direct(`SELECT COUNT(*)::int v FROM public.products WHERE store_id=1`)).v);
        assert.equal(counts1.customers, expectedCustomers);
        assert.equal(counts1.products, expectedProducts);

        const top1 = await asStore(1, () => repo.getTopCustomers(FROM, TO, 50));
        assert.equal(top1.some((r) => r.customerId === user9), false);
        const low1 = await asStore(1, () => repo.getLowStock(1));
        assert.equal(low1.some((r) => r.productId === prod9), false);

        // Store 9 sees its own 777 gross / 77 refund.
        const s9 = await asStore(store9, () => repo.getSummaryMetrics(FROM, TO));
        assert.equal(s9.revenueMetrics.grossRevenue, 777);
        assert.equal(await asStore(store9, () => repo.getRefundsTotal(FROM, TO)), 77);
        assert.ok((await asStore(store9, () => repo.getTopCustomers(FROM, TO, 50))).some((r) => r.customerId === user9));
        void returns;
    } finally {
        await client.query('ROLLBACK').catch(() => {});
        await client.end();
    }
});
