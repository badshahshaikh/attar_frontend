import test from 'node:test';
import assert from 'node:assert/strict';

import GetSummaryUseCase from '../../../src/modules/analytics/application/use-cases/GetSummaryUseCase.js';

const WINDOW = {
    from: new Date('2026-11-01T00:00:00.000Z'),
    to: new Date('2026-11-08T00:00:00.000Z'),
    previousFrom: new Date('2026-10-25T00:00:00.000Z'),
    previousTo: new Date('2026-11-01T00:00:00.000Z'),
};

function repo(overrides = {}) {
    return {
        getOrderCounts: async () => ({
            totalOrders: 45,
            pendingOrders: 5,
            shippedOrders: 4,
            completedOrders: 28,
            cancelledOrders: 3,
        }),
        getRevenueMetrics: async () => ({ grossRevenue: 100000, qualifyingOrders: 40, itemsSold: 88 }),
        getRefundsTotal: async () => 5000,
        getNewCustomers: async () => 12,
        getCatalogCounts: async () => ({ customers: 120, products: 45 }),
        ...overrides,
    };
}

test('summary computes net revenue, AOV and catalog totals', async () => {
    const useCase = new GetSummaryUseCase(repo());
    const result = await useCase.execute({ ...WINDOW, compare: false });

    // Order counts (ALL orders)
    assert.equal(result.current.totalOrders, 45);
    assert.equal(result.current.pendingOrders, 5);
    assert.equal(result.current.shippedOrders, 4);
    assert.equal(result.current.completedOrders, 28);
    assert.equal(result.current.cancelledOrders, 3);
    // Revenue metrics (qualifying only)
    assert.equal(result.current.qualifyingOrders, 40);
    assert.equal(result.current.grossRevenue, 100000);
    assert.equal(result.current.refunds, 5000);
    assert.equal(result.current.netRevenue, 95000);
    assert.equal(result.current.revenue, 95000, 'revenue mirrors netRevenue');
    assert.equal(result.current.averageOrderValue, 2500, 'AOV = gross / qualifying orders');
    assert.equal(result.current.itemsSold, 88);
    assert.equal(result.current.newCustomers, 12);
    assert.equal(result.current.customers, 120);
    assert.equal(result.current.products, 45);
    assert.equal(result.change, undefined, 'no change block when compare=false');
});

test('cancelled and unpaid-pending orders count in status totals but not revenue/items/AOV', async () => {
    // 45 total orders: 3 cancelled + 5 unpaid-pending + 37 qualifying paid.
    // Only the 37 qualifying orders contribute revenue/items/AOV.
    const useCase = new GetSummaryUseCase(
        repo({
            getOrderCounts: async () => ({
                totalOrders: 45,
                pendingOrders: 5,
                shippedOrders: 4,
                completedOrders: 28,
                cancelledOrders: 3,
            }),
            getRevenueMetrics: async () => ({ grossRevenue: 74000, qualifyingOrders: 37, itemsSold: 60 }),
            getRefundsTotal: async () => 0,
        })
    );

    const result = await useCase.execute({ ...WINDOW, compare: false });

    // Status counts include the cancelled + unpaid orders.
    assert.equal(result.current.totalOrders, 45);
    assert.equal(result.current.cancelledOrders, 3);
    assert.equal(result.current.pendingOrders, 5);
    // Revenue side excludes them.
    assert.equal(result.current.qualifyingOrders, 37, 'cancelled + unpaid are not qualifying');
    assert.equal(result.current.grossRevenue, 74000);
    assert.equal(result.current.itemsSold, 60, 'items sold excludes cancelled/unpaid orders');
    assert.equal(result.current.averageOrderValue, 2000, 'AOV uses qualifying orders only');
});

test('summary with compare adds previous window and % change', async () => {
    const useCase = new GetSummaryUseCase(
        repo({
            getOrderCounts: async () => ({ totalOrders: 45, pendingOrders: 2, shippedOrders: 1, completedOrders: 20, cancelledOrders: 1 }),
            getRevenueMetrics: async (from) => {
                const isPrev = from.toISOString() === WINDOW.previousFrom.toISOString();
                return isPrev
                    ? { grossRevenue: 80000, qualifyingOrders: 40, itemsSold: 50 }
                    : { grossRevenue: 100000, qualifyingOrders: 40, itemsSold: 88 };
            },
            getRefundsTotal: async () => 0,
        })
    );

    const result = await useCase.execute({ ...WINDOW, compare: true });

    assert.equal(result.current.netRevenue, 100000);
    assert.equal(result.previous.netRevenue, 80000);
    assert.equal(result.change.netRevenue, 25, '(100000-80000)/80000 = 25%');
    assert.equal(result.change.revenue, 25, 'revenue change mirrors netRevenue change');
    assert.equal(result.change.customers, null, 'point-in-time catalog change is null');
    assert.equal(result.change.products, null);
});

test('summary change is null when previous value is zero', async () => {
    const useCase = new GetSummaryUseCase(
        repo({
            getOrderCounts: async () => ({ totalOrders: 2, pendingOrders: 0, shippedOrders: 0, completedOrders: 2, cancelledOrders: 0 }),
            getRevenueMetrics: async (from) => {
                const isPrev = from.toISOString() === WINDOW.previousFrom.toISOString();
                return isPrev
                    ? { grossRevenue: 0, qualifyingOrders: 0, itemsSold: 0 }
                    : { grossRevenue: 5000, qualifyingOrders: 2, itemsSold: 2 };
            },
            getRefundsTotal: async () => 0,
            getNewCustomers: async () => 0,
        })
    );

    const result = await useCase.execute({ ...WINDOW, compare: true });
    assert.equal(result.change.netRevenue, null, 'division by zero previous yields null');
    assert.equal(result.change.qualifyingOrders, null);
});

test('summary AOV is zero when there are no qualifying orders', async () => {
    const useCase = new GetSummaryUseCase(
        repo({
            getOrderCounts: async () => ({ totalOrders: 3, pendingOrders: 3, shippedOrders: 0, completedOrders: 0, cancelledOrders: 0 }),
            getRevenueMetrics: async () => ({ grossRevenue: 0, qualifyingOrders: 0, itemsSold: 0 }),
            getRefundsTotal: async () => 0,
        })
    );

    const result = await useCase.execute({ ...WINDOW, compare: false });
    assert.equal(result.current.averageOrderValue, 0);
    assert.equal(result.current.totalOrders, 3, 'unpaid orders still counted as orders');
    assert.equal(result.current.qualifyingOrders, 0);
});