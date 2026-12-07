import test from 'node:test';
import assert from 'node:assert/strict';
import { createCustomerOrderRepository } from '../../../src/modules/customer/customer-order.repository.js';

function buildVariantOrderRepository() {
    const product = {
        id: 8,
        name: 'Cotton Shirt',
        status: 'active',
        in_stock: true,
        stock_quantity: 5,
        variants: [
            { id: 'small-black', status: 'active', stockQuantity: 2 },
            { id: 'medium-white', status: 'active', stockQuantity: 3 },
        ],
    };
    const queries = [];
    const client = {
        async query(sql, values = []) {
            queries.push({ sql, values });
            if (/SELECT id, name, status, in_stock, stock_quantity, variants/.test(sql)) {
                return { rows: [{ ...product }] };
            }
            if (/SET variants = \$2::jsonb/.test(sql)) {
                product.variants = JSON.parse(values[1]);
                product.stock_quantity = values[2];
                product.in_stock = values[3];
                return { rows: [{ in_stock: product.in_stock }] };
            }
            if (sql.startsWith('INSERT INTO public.orders')) {
                return { rows: [{
                    id: 1,
                    order_number: values[0],
                    status: 'placed',
                    subtotal: values[2],
                    shipping: values[3],
                    total: values[4],
                    contact_name: values[5],
                    contact_phone: values[6],
                    shipping_address: {},
                }] };
            }
            if (sql.startsWith('INSERT INTO public.order_items')) return { rows: [{ id: 1 }] };
            if (/FROM public\.order_items WHERE order_id = \$1/.test(sql)) return { rows: [] };
            throw new Error(`Unexpected SQL: ${sql}`);
        },
    };
    const repository = createCustomerOrderRepository({
        query: async () => ({ rows: [] }),
        withTransaction: (callback) => callback(client),
    });
    return { repository, product, queries };
}

const orderArgs = (quantity) => ({
    orderNumber: 'MSF-000101-VARIANT',
    address: {},
    contactName: 'Customer',
    contactPhone: '9876543210',
    source: 'web',
    lines: [{
        productId: 8,
        productName: 'Cotton Shirt',
        size: 'S / Black',
        variantId: 'small-black',
        variantSnapshot: { id: 'small-black' },
        quantity,
        unitPrice: 500,
        lineTotal: quantity * 500,
    }],
    subtotal: quantity * 500,
    shipping: 150,
    total: quantity * 500 + 150,
});

test('variant stock is deducted independently under the product row lock', async () => {
    const { repository, product, queries } = buildVariantOrderRepository();
    await repository.create(1, orderArgs(1));

    assert.equal(product.variants[0].stockQuantity, 1);
    assert.equal(product.variants[1].stockQuantity, 3);
    assert.equal(product.stock_quantity, 4);
    assert.ok(queries.some(({ sql }) => /FOR UPDATE/.test(sql)));
});

test('variant inventory rejects overselling without changing any variant', async () => {
    const { repository, product } = buildVariantOrderRepository();
    await assert.rejects(
        repository.create(1, orderArgs(3)),
        (error) => error.code === 'INSUFFICIENT_STOCK'
    );

    assert.equal(product.variants[0].stockQuantity, 2);
    assert.equal(product.variants[1].stockQuantity, 3);
});
