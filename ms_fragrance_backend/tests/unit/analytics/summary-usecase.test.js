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
            processingOrders: 3,
            awaitingPaymentOrders: 2,
            awaitingPaymentAmount: 1500,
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
    assert.equal(result.current.processingOrders, 3);
    assert.equal(result.current.awaitingPaymentOrders, 2);
    assert.equal(result.current.awaitingPaymentAmount, 1500);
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

test('summary uses the single merged metrics query when the repository provides it', async () => {
    let mergedCalls = 0;
    const useCase = new GetSummaryUseCase({
        getSummaryMetrics: async () => {
            mergedCalls += 1;
            return {
                orderCounts: {
                    totalOrders: 3,
                    pendingOrders: 1,
                    newOrders: 1,
                    processingOrders: 1,
                    awaitingPaymentOrders: 0,
                    awaitingPaymentAmount: 0,
                    shippedOrders: 0,
                    completedOrders: 2,
                    cancelledOrders: 0,
                },
                revenueMetrics: { grossRevenue: 1000, qualifyingOrders: 2, itemsSold: 2 },
                refundsTotal: 100,
                newCustomers: 4,
                returnedOrders: 1,
                refundedReturns: 2,
            };
        },
        getOrderCounts: async () => { throw new Error('should not be called'); },
        getRevenueMetrics: async () => { throw new Error('should not be called'); },
        getRefundsTotal: async () => { throw new Error('should not be called'); },
        getNewCustomers: async () => { throw new Error('should not be called'); },
        getCatalogCounts: async () => ({ customers: 10, products: 5 }),
    });

    const result = await useCase.execute({ ...WINDOW, compare: false });

    assert.equal(mergedCalls, 1);
    assert.equal(result.current.totalOrders, 3);
    assert.equal(result.current.netRevenue, 900);
    assert.equal(result.current.newCustomers, 4);
    assert.equal(result.current.processingOrders, 1);
    assert.equal(result.current.newOrders, 1);
    assert.equal(result.current.returnedOrders, 1);
    assert.equal(result.current.refundedReturns, 2);
    assert.equal(result.current.customers, 10);
});

test('unpaid placed orders appear in awaitingPayment but NOT in pendingOrders, revenue or items sold', async () => {
    // 45 total: 3 cancelled + 5 unpaid-pending + 37 qualifying paid.
    // pendingOrders counts only PAID awaiting-fulfilment orders (0 here).
    const useCase = new GetSummaryUseCase(
        repo({
            getOrderCounts: async () => ({
                totalOrders: 45,
                pendingOrders: 0,
                awaitingPaymentOrders: 5,
                awaitingPaymentAmount: 4200,
                shippedOrders: 4,
                completedOrders: 28,
                cancelledOrders: 3,
            }),
            getRevenueMetrics: async () => ({ grossRevenue: 74000, qualifyingOrders: 37, itemsSold: 60 }),
            getRefundsTotal: async () => 0,
        })
    );

    const result = await useCase.execute({ ...WINDOW, compare: false });

    // Unpaid orders are counted as awaiting payment, not as pending.
    assert.equal(result.current.awaitingPaymentOrders, 5);
    assert.equal(result.current.awaitingPaymentAmount, 4200);
    assert.equal(result.current.pendingOrders, 0, 'unpaid orders are not pending fulfilment');
    // They never contribute revenue, items or AOV.
    assert.equal(result.current.qualifyingOrders, 37);
    assert.equal(result.current.grossRevenue, 74000);
    assert.equal(result.current.itemsSold, 60);
    assert.equal(result.current.averageOrderValue, 2000);
    // Cancelled still counted in status totals.
    assert.equal(result.current.cancelledOrders, 3);
    assert.equal(result.current.totalOrders, 45);
});

test('summary with compare adds previous window and % change (incl. awaiting payment)', async () => {
    const useCase = new GetSummaryUseCase(
        repo({
            getOrderCounts: async (from) => {
                const isPrev = from.toISOString() === WINDOW.previousFrom.toISOString();
                return isPrev
                    ? { totalOrders: 40, pendingOrders: 1, awaitingPaymentOrders: 1, awaitingPaymentAmount: 500, shippedOrders: 1, completedOrders: 20, cancelledOrders: 1 }
                    : { totalOrders: 45, pendingOrders: 2, awaitingPaymentOrders: 2, awaitingPaymentAmount: 1500, shippedOrders: 1, completedOrders: 20, cancelledOrders: 1 };
            },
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
    assert.equal(result.change.awaitingPaymentOrders, 100, '(2-1)/1 = 100%');
    assert.equal(result.change.awaitingPaymentAmount, 200, '(1500-500)/500 = 200%');
    assert.equal(result.change.customers, null, 'point-in-time catalog change is null');
    assert.equal(result.change.products, null);
});

test('summary change is null when previous value is zero', async () => {
    const useCase = new GetSummaryUseCase(
        repo({
            getOrderCounts: async () => ({ totalOrders: 2, pendingOrders: 0, awaitingPaymentOrders: 0, awaitingPaymentAmount: 0, shippedOrders: 0, completedOrders: 2, cancelledOrders: 0 }),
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
            getOrderCounts: async () => ({ totalOrders: 3, pendingOrders: 0, awaitingPaymentOrders: 3, awaitingPaymentAmount: 3000, shippedOrders: 0, completedOrders: 0, cancelledOrders: 0 }),
            getRevenueMetrics: async () => ({ grossRevenue: 0, qualifyingOrders: 0, itemsSold: 0 }),
            getRefundsTotal: async () => 0,
        })
    );

    const result = await useCase.execute({ ...WINDOW, compare: false });
    assert.equal(result.current.averageOrderValue, 0);
    assert.equal(result.current.totalOrders, 3, 'unpaid orders still counted as orders');
    assert.equal(result.current.awaitingPaymentOrders, 3);
    assert.equal(result.current.qualifyingOrders, 0);
});

test('real numbers: 21 orders, 6 delivered+paid, 15 placed+unpaid', async () => {
    const useCase = new GetSummaryUseCase(
        repo({
            getOrderCounts: async () => ({
                totalOrders: 21,
                pendingOrders: 0,
                awaitingPaymentOrders: 15,
                awaitingPaymentAmount: 15167,
                shippedOrders: 0,
                completedOrders: 6,
                cancelledOrders: 0,
            }),
            getRevenueMetrics: async () => ({ grossRevenue: 4814, qualifyingOrders: 6, itemsSold: 6 }),
            getRefundsTotal: async () => 0,
        })
    );

    const result = await useCase.execute({ ...WINDOW, compare: false });

    assert.equal(result.current.totalOrders, 21);
    assert.equal(result.current.pendingOrders, 0);
    assert.equal(result.current.awaitingPaymentOrders, 15);
    assert.equal(result.current.awaitingPaymentAmount, 15167);
    assert.equal(result.current.grossRevenue, 4814);
    assert.equal(result.current.completedOrders, 6);
    assert.equal(result.current.averageOrderValue, 802.33, '4814 / 6 = 802.33');
});