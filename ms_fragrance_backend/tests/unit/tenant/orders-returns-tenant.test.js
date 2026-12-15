import test from 'node:test';
import assert from 'node:assert/strict';
import { createCustomerOrderRepository } from '../../../src/modules/customer/customer-order.repository.js';
import { createReturnsRepository } from '../../../src/modules/returns/returns.repository.js';
import { runWithStore } from '../../../src/shared/database/tenant-context.js';

// P0-07 (docs/MULTITENANT_P0_PLAN.md): orders + returns repositories scope
// every statement by store_id (joins match store_id across tables, inserts
// stamp it). Webhook lookup (findByRazorpayOrderId) is the exception: it
// resolves the store FROM THE ORDER row, never from the request/ALS.
// DB variant: tests/integration/tenant/orders-returns-leak.test.js.

function recordingQuery(row = { id: 5, store_id: 9, order_id: 6 }) {
    const calls = [];
    const query = async (text, values) => {
        calls.push({ text: String(text), values });
        if (String(text).includes('COUNT(*)')) return { rows: [{ total: 0 }] };
        return { rows: [row] };
    };
    return { calls, query };
}

function fakeClient(calls) {
    return {
        async query(text, values) {
            calls.push({ text: String(text), values });
            const t = String(text);
            if (t.includes('FOR UPDATE') && t.includes('public.products')) return { rows: [{ id: 5, name: 'X', status: 'active', in_stock: true, stock_quantity: 5, variants: [] }] };
            if (t.startsWith('INSERT INTO public.orders')) return { rows: [{ id: 9 }] };
            if (t.includes('inspected_at') && t.startsWith('SELECT')) return { rows: [{ inspected_at: new Date().toISOString() }] };
            if (t.includes('FROM public.return_items ri')) return { rows: [{ id: 3, product_id: 5, quantity: 1, variant_id: null }] };
            if (t.includes('FROM public.products WHERE')) return { rows: [{ id: 5, in_stock: true, variants: [], stock_quantity: 1 }] };
            if (t.includes('RETURNING id') && t.startsWith('INSERT INTO public.returns')) return { rows: [{ id: 11 }] };
            if (t.startsWith('UPDATE public.returns')) return { rows: [{ id: 5, order_id: 6, status: 'approved' }] };
            if (t.startsWith('INSERT INTO public.return_refunds')) return { rows: [{ id: 4 }] };
            return { rows: [{ id: 5, stock_quantity: 4 }] };
        },
    };
}

const asStore = (id, fn) => runWithStore({ id, slug: `store-${id}` }, fn);
const last = (calls) => calls.at(-1);

test('order lookups are scoped to the current store', async () => {
    const { calls, query } = recordingQuery();
    const repo = createCustomerOrderRepository({ query });

    await asStore(9, () => repo.findProductsByIds([1, 2]));
    assert.match(last(calls).text, /store_id\s*=\s*\$2/);
    assert.deepEqual(last(calls).values, [[1, 2], 9]);

    await asStore(9, () => repo.findCustomerForManualOrder({ id: 5 }));
    assert.match(last(calls).text, /store_id\s*=\s*\$2/);
    assert.deepEqual(last(calls).values, [5, 9]);

    await asStore(9, () => repo.findCustomerForManualOrder({ phone: '9876543210' }));
    assert.match(last(calls).text, /store_id\s*=\s*\$2/);
    assert.deepEqual(last(calls).values, ['9876543210', 9]);

    const listBase = calls.length;
    await asStore(9, () => repo.list(7, 10));
    assert.match(calls[listBase].text, /store_id\s*=\s*\$2/);
    assert.deepEqual(calls[listBase].values, [7, 9, 10]);
    assert.match(calls[listBase + 1].text, /FROM public\.order_items[\s\S]*store_id\s*=\s*\$2/);
    assert.deepEqual(calls[listBase + 1].values, [[5], 9]);

    await asStore(9, () => repo.findByOrderNumber(7, 'MSF-1'));
    assert.match(last(calls).text, /store_id\s*=\s*\$2/); // last call = items
    assert.deepEqual(calls.at(-2).values, [7, 'MSF-1', 9]);

    await asStore(9, () => repo.findByOrderNumber(null, 'MSF-1'));
    assert.deepEqual(calls.at(-2).values, ['MSF-1', 9]);
});

test('razorpay link + admin order queries are scoped (joins match store)', async () => {
    const { calls, query } = recordingQuery();
    const repo = createCustomerOrderRepository({ query });

    let base = calls.length;
    await asStore(9, () => repo.linkRazorpayOrder(7, 'MSF-1', 'order_x'));
    assert.match(calls[base].text, /store_id\s*=\s*\$4/);
    assert.deepEqual(calls[base].values, [7, 'MSF-1', 'order_x', 9]);

    base = calls.length;
    await asStore(9, () => repo.linkRazorpayOrder(null, 'MSF-1', 'order_x'));
    assert.match(calls[base].text, /store_id\s*=\s*\$3/);
    assert.deepEqual(calls[base].values, ['MSF-1', 'order_x', 9]);

    base = calls.length;
    await asStore(9, () => repo.findAllAdmin({ search: 'bob', status: 'placed', page: 1, limit: 10 }));
    assert.match(calls[base].text, /o\.store_id\s*=\s*\$1/);
    assert.match(calls[base].text, /u\.store_id\s*=\s*o\.store_id/);
    assert.deepEqual(calls[base].values, [9, '%bob%', 'placed']);

    base = calls.length;
    await asStore(9, () => repo.findByIdAdmin(5));
    assert.match(calls[base].text, /o\.store_id\s*=\s*\$2/);
    assert.deepEqual(calls[base].values, [5, 9]);

    base = calls.length;
    await asStore(9, () => repo.updateOrderStatus(5, { status: 'placed' }));
    const upd = calls.slice(base).find((c) => c.text.includes('UPDATE public.orders'));
    assert.match(upd.text, /store_id\s*=\s*\$3/);
    assert.deepEqual(upd.values, ['placed', 5, 9]);
});

test('webhook lookup resolves the store from the order row, not the request', async () => {
    const { calls, query } = recordingQuery({ id: 5, store_id: 3, total: '100.00' });
    const repo = createCustomerOrderRepository({ query });

    const order = await asStore(9, () => repo.findByRazorpayOrderId('order_x'));
    assert.equal(order.store_id, 3);
    assert.doesNotMatch(calls[0].text, /store_id\s*=/); // unscoped lookup by razorpay id
    assert.match(calls[1].text, /store_id\s*=\s*\$2/); // items scoped by ORDER's store
    assert.deepEqual(calls[1].values, [5, 3]);

    await repo.markPaid({ orderId: 5, razorpayOrderId: 'order_x', razorpayPaymentId: 'pay_1', storeId: 3 });
    const upd = calls.find((c) => c.text.includes("payment_status = 'paid'"));
    assert.match(upd.text, /store_id\s*=\s*\$4/);
    assert.deepEqual(upd.values, [5, 'order_x', 'pay_1', 3]);
});

test('order create locks/stamps products, orders and items with the store', async () => {
    const calls = [];
    const client = fakeClient(calls);
    const repo = createCustomerOrderRepository({
        query: async () => { throw new Error('pool query must not be used in tx create'); },
        withTransaction: async (cb) => cb(client),
    });

    await asStore(9, () => repo.create(7, {
        orderNumber: 'MSF-1', address: {}, contactName: 'Bob', contactPhone: '9000000000',
        notes: null, source: 'web',
        lines: [{ productId: 5, quantity: 1, productName: 'X', size: null, unitPrice: 10, lineTotal: 10, variantId: null, variantSnapshot: {} }],
        subtotal: 10, shipping: 0, total: 10,
    }));

    const lock = calls.find((c) => c.text.includes('FOR UPDATE'));
    assert.match(lock.text, /store_id\s*=\s*\$2/);
    assert.deepEqual(lock.values, [5, 9]);

    const deduct = calls.find((c) => c.text.includes('stock_quantity = stock_quantity - $2'));
    assert.match(deduct.text, /store_id\s*=\s*\$3/);
    assert.deepEqual(deduct.values, [5, 1, 9]);

    const insertOrder = calls.find((c) => c.text.startsWith('INSERT INTO public.orders'));
    assert.match(insertOrder.text, /store_id/);
    assert.equal(insertOrder.values.at(-1), 9);

    const insertItem = calls.find((c) => c.text.startsWith('INSERT INTO public.order_items'));
    assert.match(insertItem.text, /store_id/);
    assert.equal(insertItem.values.at(-1), 9);
});

test('returns listing/eligibility/detail reads are scoped with matching joins', async () => {
    const { calls, query } = recordingQuery();
    const repo = createReturnsRepository({ query, withTransaction: async (cb) => cb({ query }) });

    let base = calls.length;
    await asStore(9, () => repo.findAllAdmin({ search: 'bob', status: 'requested' }));
    assert.match(calls[base].text, /r\.store_id\s*=\s*\$1/);
    assert.match(calls[base].text, /o\.store_id\s*=\s*r\.store_id/);
    assert.match(calls[base].text, /u\.store_id\s*=\s*o\.store_id/);
    assert.deepEqual(calls[base].values, [9, '%bob%', 'requested']);
    assert.match(calls[base + 1].text, /rf\.store_id\s*=\s*r\.store_id/);

    base = calls.length;
    await asStore(9, () => repo.findOrderForEligibility(6));
    assert.match(calls[base].text, /o\.store_id\s*=\s*\$2/);
    assert.deepEqual(calls[base].values, [6, 9]);
    assert.deepEqual(calls[base + 1].values, [6, 9]);
    assert.match(calls[base + 2].text, /r\.store_id\s*=\s*\$2/);
    assert.match(calls[base + 2].text, /r\.store_id\s*=\s*ri\.store_id/);

    base = calls.length;
    await asStore(9, () => repo.findByIdAdmin(5));
    assert.match(calls[base].text, /r\.store_id\s*=\s*\$2/);
    assert.match(calls[base + 1].text, /ri\.store_id\s*=\s*\$2/);
    assert.match(calls[base + 1].text, /oi\.store_id\s*=\s*ri\.store_id/);
    assert.deepEqual(calls[base + 3].values, [5, 9]); // refund read
    assert.deepEqual(last(calls).values, [6, 9]); // order snapshot (header.order_id = 6)
});

test('returns writes stamp store_id and transitions are scoped', async () => {
    const calls = [];
    const client = fakeClient(calls);
    const repo = createReturnsRepository({ query: client.query, withTransaction: async (cb) => cb(client) });
    const admin = { id: 2, name: 'Admin' };

    await asStore(9, () => repo.createReturnTx(client, {
        returnNumber: 'RMA-1', orderId: 6, customerReason: 'Damaged', internalNotes: null,
        deliveredAt: new Date().toISOString(), daysAfterDelivery: 1, admin,
        lines: [{ orderItemId: 7, productId: 5, productName: 'X', size: null, quantity: 1, unitPrice: 10, lineTotal: 10, variantId: null, variantSnapshot: {} }],
    }));
    for (const table of ['returns', 'return_items', 'return_status_history']) {
        const ins = calls.find((c) => c.text.startsWith(`INSERT INTO public.${table}`));
        assert.match(ins.text, /store_id/, `${table} insert stamps store_id`);
        assert.equal(ins.values.at(-1), 9, `${table} insert value`);
    }

    calls.length = 0;
    await asStore(9, () => repo.transitionStatusTx(client, 5, 'requested', 'approved', admin, 'ok'));
    const upd = calls.find((c) => c.text.startsWith('UPDATE public.returns'));
    assert.match(upd.text, /store_id\s*=\s*\$4/);
    assert.deepEqual(upd.values, [5, 'approved', 'requested', 9]);

    calls.length = 0;
    await asStore(9, () => repo.confirmInspectionTx(client, 5));
    assert.deepEqual(last(calls).values, [5, 9]);

    calls.length = 0;
    await asStore(9, () => repo.recordRefundTx(client, 5, { amount: 10, method: 'upi', reference: null, refundedAt: null }, admin));
    const refundUpd = calls.find((c) => c.text.startsWith('UPDATE public.returns'));
    assert.match(refundUpd.text, /store_id\s*=\s*\$2/);
    assert.deepEqual(refundUpd.values, [5, 9]);
    const refundIns = calls.find((c) => c.text.startsWith('INSERT INTO public.return_refunds'));
    assert.equal(refundIns.values.at(-1), 9);
});

test('returns stock restoration + helpers are scoped', async () => {
    const calls = [];
    const client = fakeClient(calls);
    const repo = createReturnsRepository({ query: client.query, withTransaction: async (cb) => cb(client) });

    await asStore(9, () => repo.restoreStockTx(client, 5));
    const guard = calls.find((c) => c.text.includes('SELECT inspected_at'));
    assert.match(guard.text, /store_id\s*=\s*\$2/);
    assert.deepEqual(guard.values, [5, 9]);
    const markDone = calls.find((c) => c.text.includes('stock_restored = TRUE'));
    assert.match(markDone.text, /store_id\s*=\s*\$2/);
    assert.deepEqual(markDone.values, [3, 9]);
    const prodUpd = calls.find((c) => c.text.startsWith('UPDATE public.products'));
    assert.match(prodUpd.text, /store_id\s*=\s*\$3/);
    assert.deepEqual(prodUpd.values, [5, 1, 9]);

    await asStore(9, () => repo.findForUpdateTx(client, 5));
    assert.deepEqual(last(calls).values, [5, 9]);

    await asStore(9, () => repo.sumReturnLinesTx(client, 5));
    assert.deepEqual(last(calls).values, [5, 9]);

    const { calls: q2, query } = recordingQuery();
    const repo2 = createReturnsRepository({ query, withTransaction: async (cb) => cb({ query }) });
    await asStore(9, () => repo2.stampDeliveredAt(6, '2026-01-01T00:00:00Z'));
    assert.match(last(q2).text, /store_id\s*=\s*\$3/);
    assert.deepEqual(last(q2).values, [6, '2026-01-01T00:00:00Z', 9]);
});

test('orders/returns fall back to store 1 without tenant context', async () => {
    const { calls, query } = recordingQuery();
    const orders = createCustomerOrderRepository({ query });
    const returns = createReturnsRepository({ query, withTransaction: async (cb) => cb({ query }) });

    await orders.findByIdAdmin(5);
    assert.deepEqual(calls[0].values, [5, 1]);

    await returns.findByIdAdmin(5);
    assert.deepEqual(calls.at(-4).values, [5, 1]);
});
