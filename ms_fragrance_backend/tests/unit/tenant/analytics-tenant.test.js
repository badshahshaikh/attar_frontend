import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnalyticsRepository, QUALIFYING_ORDER_SQL } from '../../../src/modules/analytics/analytics.repository.js';
import { buildCacheKey } from '../../../src/modules/analytics/analytics.controller.js';
import { runWithStore } from '../../../src/shared/database/tenant-context.js';

// P0-08 (docs/MULTITENANT_P0_PLAN.md): every analytics aggregate is scoped
// by ALS store_id (appended as the last window param $3, or $1/$2 where no
// window exists); the qualifying-order rule is untouched. Cache keys are
// prefixed with the store id so tenants never share cached dashboards.
// DB variant: tests/integration/tenant/analytics-leak.test.js.

function recordingQuery(row = { total: 0 }) {
    const calls = [];
    const query = async (text, values) => {
        calls.push({ text: String(text), values });
        return { rows: [row] };
    };
    return { calls, query };
}

const asStore = (id, fn) => runWithStore({ id, slug: `store-${id}` }, fn);
const FROM = new Date('2026-01-01T00:00:00.000Z');
const TO = new Date('2026-02-01T00:00:00.000Z');
const last = (calls) => calls.at(-1);

test('qualifying-order rule is unchanged', () => {
    assert.equal(QUALIFYING_ORDER_SQL, `payment_status = 'paid' AND status <> 'cancelled'`);
});

test('windowed analytics queries append store_id as $3', async () => {
    const { calls, query } = recordingQuery();
    const repo = createAnalyticsRepository({ query });

    for (const invoke of [
        () => repo.getOrderCounts(FROM, TO),
        () => repo.getSummaryMetrics(FROM, TO),
        () => repo.getRevenueMetrics(FROM, TO),
        () => repo.getRefundsTotal(FROM, TO),
        () => repo.getNewCustomers(FROM, TO),
        () => repo.getRevenueDaily(FROM, TO),
        () => repo.getOrderStatusCounts(FROM, TO),
        () => repo.getNewCustomersDaily(FROM, TO),
        () => repo.getCustomerBuyerStats(FROM, TO),
        () => repo.getCategorySales(FROM, TO),
        () => repo.getRefunds(FROM, TO),
    ]) {
        await asStore(9, invoke);
        assert.match(last(calls).text, /store_id\s*=\s*\$3/);
        assert.deepEqual(last(calls).values, [FROM.toISOString(), TO.toISOString(), 9]);
    }
});

test('summary subqueries (items, refunds, customers, returns) are store-scoped', async () => {
    const { calls, query } = recordingQuery();
    const repo = createAnalyticsRepository({ query });

    await asStore(9, () => repo.getSummaryMetrics(FROM, TO));
    const { text } = calls[0];
    assert.match(text, /JOIN public\.orders o2 ON o2\.id = oi\.order_id AND o2\.store_id = oi\.store_id/);
    assert.match(text, /FROM public\.return_refunds\s+WHERE refunded_at >= \$1 AND refunded_at < \$2\s+AND store_id = \$3/);
    assert.match(text, /FROM public\.users\s+WHERE role = 'customer'\s+AND created_at >= \$1 AND created_at < \$2\s+AND store_id = \$3/);
    assert.match(text, /FROM public\.returns\s+WHERE status IN \('received','refund_pending','refunded'\)\s+AND created_at >= \$1 AND created_at < \$2\s+AND store_id = \$3/);
});

test('non-windowed and limit queries place store_id correctly', async () => {
    const { calls, query } = recordingQuery();
    const repo = createAnalyticsRepository({ query });

    await asStore(9, () => repo.getCatalogCounts());
    assert.match(last(calls).text, /FROM public\.users WHERE role = 'customer' AND store_id = \$1/);
    assert.match(last(calls).text, /FROM public\.products WHERE store_id = \$1\) AS products/);
    assert.deepEqual(last(calls).values, [9]);

    await asStore(9, () => repo.getTopCustomers(FROM, TO, 5));
    assert.match(last(calls).text, /o\.store_id\s*=\s*\$3/);
    assert.match(last(calls).text, /u\.store_id\s*=\s*o\.store_id/);
    assert.deepEqual(last(calls).values, [FROM.toISOString(), TO.toISOString(), 9, 5]);

    await asStore(9, () => repo.getProductSales(FROM, TO, { limit: 5, order: 'desc' }));
    assert.match(last(calls).text, /o\.store_id\s*=\s*\$3/);
    assert.match(last(calls).text, /LIMIT \$4/);
    assert.deepEqual(last(calls).values, [FROM.toISOString(), TO.toISOString(), 9, 5]);

    await asStore(9, () => repo.getLowStock(3));
    assert.match(last(calls).text, /store_id\s*=\s*\$2/);
    assert.deepEqual(last(calls).values, [3, 9]);

    await asStore(9, () => repo.getOutOfStock());
    assert.match(last(calls).text, /\(in_stock = false OR stock_quantity = 0\) AND store_id = \$1/);
    assert.deepEqual(last(calls).values, [9]);
});

test('analytics falls back to store 1 without tenant context', async () => {
    const { calls, query } = recordingQuery();
    const repo = createAnalyticsRepository({ query });

    await repo.getOrderCounts(FROM, TO);
    assert.deepEqual(last(calls).values, [FROM.toISOString(), TO.toISOString(), 1]);
});

test('cache key is prefixed with the store id (same query, two stores → two keys)', () => {
    assert.equal(buildCacheKey('summary', { range: 'last7' }, 9), '9:summary:{"range":"last7"}:admin');
    assert.equal(buildCacheKey('summary', { range: 'last7' }, 1), '1:summary:{"range":"last7"}:admin');
    assert.notEqual(
        buildCacheKey('summary', { range: 'last7' }, 9),
        buildCacheKey('summary', { range: 'last7' }, 1)
    );
    // Legacy two-arg call defaults to the fallback store (1).
    assert.equal(buildCacheKey('summary', { range: 'last7' }), '1:summary:{"range":"last7"}:admin');
});
