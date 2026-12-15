import test from 'node:test';
import assert from 'node:assert/strict';

import { createAnalyticsRepository } from '../../../src/modules/analytics/analytics.repository.js';

const FROM = new Date('2026-11-01T00:00:00.000Z');
const TO = new Date('2026-11-08T00:00:00.000Z');

function build() {
    const queries = [];
    const query = async (sql, values = []) => {
        queries.push({ sql, values });
        return { rows: [] };
    };
    return { repository: createAnalyticsRepository({ query }), queries };
}

test('customer buyer stats excludes guest orders and uses the qualifying rule', async () => {
    const { repository, queries } = build();
    await repository.getCustomerBuyerStats(FROM, TO);
    const { sql } = queries[0];
    assert.ok(/user_id IS NOT NULL/.test(sql), 'guest orders are excluded');
    assert.ok(/payment_status = 'paid' AND status <> 'cancelled'/.test(sql), 'qualifying rule applied');
});

test('top customers never selects password_hash and is limited by bind', async () => {
    const { repository, queries } = build();
    await repository.getTopCustomers(FROM, TO, 10);
    const { sql, values } = queries[0];
    assert.ok(!/password_hash/.test(sql), 'no auth material selected');
    // P0-08: store_id (fallback 1) is $3, so limit moved to $4.
    assert.ok(/LIMIT \$4/.test(sql), 'limit is a bind parameter');
    assert.ok(/ORDER BY orders DESC, revenue DESC/.test(sql), 'customers with the most orders rank first');
    assert.equal(values[2], 1, 'store id is the third bind parameter');
    assert.equal(values[3], 10);
});

test('joined queries qualify the qualifying-order status with the orders alias (no ambiguous status)', async () => {
    const { repository, queries } = build();
    await repository.getTopCustomers(FROM, TO, 10);
    await repository.getCategorySales(FROM, TO);
    await repository.getProductSales(FROM, TO, { limit: 10, order: 'desc' });
    const qualified = /o\.payment_status = 'paid' AND o\.status <> 'cancelled'/;
    const bare = /(?<![\w.])status <> 'cancelled'/;
    for (const { sql } of queries) {
        assert.ok(qualified.test(sql), 'orders alias qualifies payment_status/status');
        assert.equal(bare.test(sql), false, 'no bare status reference in joined queries');
    }
});

test('category sales uses products.category with an Uncategorized fallback', async () => {
    const { repository, queries } = build();
    await repository.getCategorySales(FROM, TO);
    const { sql } = queries[0];
    assert.ok(/COALESCE\(p\.category, 'Uncategorized'\)/.test(sql), 'deleted products fall back to Uncategorized');
    assert.ok(!/fragrance_type/.test(sql), 'no fragrance-specific fields');
});

test('low stock and out of stock are separate, non-overlapping predicates', async () => {
    const { repository, queries } = build();
    await repository.getLowStock(5);
    await repository.getOutOfStock();
    const low = queries[0].sql;
    const out = queries[1].sql;
    assert.ok(/stock_quantity > 0 AND stock_quantity <= \$1/.test(low), 'low stock is positive and <= threshold');
    assert.equal(queries[0].values[0], 5, 'threshold is a bind parameter');
    assert.ok(/in_stock = false OR stock_quantity = 0/.test(out), 'out of stock predicate');
});

test('product sales direction is whitelisted (asc/desc only)', async () => {
    const { repository, queries } = build();
    await repository.getProductSales(FROM, TO, { limit: 10, order: 'asc' });
    await repository.getProductSales(FROM, TO, { limit: 10, order: 'desc' });
    assert.ok(/ORDER BY quantity ASC/.test(queries[0].sql), 'asc direction');
    assert.ok(/ORDER BY quantity DESC/.test(queries[1].sql), 'desc direction');
});

test('order counts: pending is paid-only and awaiting payment is unpaid non-cancelled', async () => {
    const { repository, queries } = build();
    await repository.getOrderCounts(FROM, TO);
    const { sql } = queries[0];
    assert.ok(
        /payment_status = 'paid'\s+AND status IN \('placed','confirmed','packed'\)/.test(sql),
        'pendingOrders requires paid + placed/confirmed/packed'
    );
    assert.ok(
        /payment_status = 'unpaid' AND status <> 'cancelled'/.test(sql),
        'awaitingPayment requires unpaid + not cancelled'
    );
    assert.ok(/status = 'placed'\)::int AS new_orders/.test(sql), 'new orders are placed orders');
    assert.ok(/SUM\(total\) FILTER/.test(sql), 'awaitingPaymentAmount sums total');
});

test('summary metrics combine counts, revenue, refunds and new customers in one query', async () => {
    const { repository, queries } = build();
    await repository.getSummaryMetrics(FROM, TO);

    assert.equal(queries.length, 1, 'summary uses one round trip');
    const { sql } = queries[0];
    assert.ok(/COUNT\(\*\) FILTER/.test(sql), 'order counts are filtered aggregates');
    assert.ok(/gross_revenue/.test(sql) && /qualifying_orders/.test(sql), 'revenue metrics included');
    assert.ok(/refunded_at >= \$1/.test(sql), 'refunds included');
    assert.ok(/returned_orders/.test(sql) && /refunded_returns/.test(sql), 'return and refund counts included');
    assert.ok(/processing_orders/.test(sql), 'processing status included');
    assert.ok(/new_orders/.test(sql), 'new-order count included');
    assert.ok(/role = 'customer'/.test(sql), 'new customer count included');
    assert.ok(/payment_status = 'paid' AND status <> 'cancelled'/.test(sql), 'same qualifying rule');
});

test('daily revenue query groups sales and refunds independently for net reporting', async () => {
    const { repository, queries } = build();
    await repository.getRevenueDaily(FROM, TO);
    const { sql, values } = queries[0];
    assert.ok(/FULL OUTER JOIN refunds_by_day/.test(sql), 'refund-only days remain visible');
    assert.ok(/gross_revenue/.test(sql) && /net_revenue/.test(sql), 'gross and net revenue are distinguished');
    assert.ok(/refunded_at AT TIME ZONE 'Asia\/Kolkata'/.test(sql), 'refund day uses business timezone');
    // P0-08: values are [from, to, storeId(fallback 1 without ALS context)].
    assert.deepEqual(values, [FROM.toISOString(), TO.toISOString(), 1]);
});

test('refunds aggregate by refunded_at in the window', async () => {
    const { repository, queries } = build();
    await repository.getRefunds(FROM, TO);
    const { sql, values } = queries[0];
    assert.ok(/SUM\(amount\)/.test(sql), 'sums refund amount');
    assert.ok(/refunded_at >= \$1 AND refunded_at < \$2/.test(sql), 'window filter on refunded_at');
    // P0-08: trailing store_id bind (fallback 1 without ALS context).
    assert.deepEqual(values, [FROM.toISOString(), TO.toISOString(), 1]);
});