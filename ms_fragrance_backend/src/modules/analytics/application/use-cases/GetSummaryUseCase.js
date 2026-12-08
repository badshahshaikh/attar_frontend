import { logger } from '../../../../shared/logging/logger.js';
import { runWithConcurrency } from '../../../../shared/concurrency/run-with-concurrency.js';

/**
 * GetSummaryUseCase — Compose the dashboard summary cards for a window and,
 * when requested, the immediately preceding window of equal length plus the
 * percentage change between them.
 *
 * Two independent parts share the same IST date window:
 *   a) Order counts from ALL orders (total, pending, awaiting-payment,
 *      shipped, completed, cancelled) — operational, includes cancelled and
 *      unpaid orders. pendingOrders = PAID orders awaiting fulfilment;
 *      awaitingPaymentOrders/Amount = unpaid, non-cancelled orders.
 *   b) Revenue metrics from QUALIFYING orders only (see QUALIFYING_ORDER_SQL):
 *      grossRevenue, qualifyingOrders, itemsSold.
 *
 * refunds       = SUM(return_refunds.amount) whose refunded_at is in the window.
 * netRevenue    = grossRevenue - refunds.
 * revenue       = netRevenue (kept as the primary card field).
 * averageOrderValue = grossRevenue / qualifyingOrders (0 when none).
 */

function round2(value) {
    return Math.round((value + Number.EPSILON) * 100) / 100;
}

function percentChange(current, previous) {
    if (previous === 0 || previous === null || previous === undefined) return null;
    return round2(((current - previous) / previous) * 100);
}

class GetSummaryUseCase {
    constructor(analyticsRepository) {
        this.analyticsRepository = analyticsRepository;
    }

    async buildWindow(from, to) {
        let counts;
        let revenue;
        let refunds;
        let newCustomers;
        let returnedOrders = 0;
        let refundedReturns = 0;

        if (typeof this.analyticsRepository.getSummaryMetrics === 'function') {
            // Production path: all window metrics in one aggregate query.
            const metrics = await this.analyticsRepository.getSummaryMetrics(from, to);
            counts = metrics.orderCounts;
            revenue = metrics.revenueMetrics;
            refunds = metrics.refundsTotal;
            newCustomers = metrics.newCustomers;
            returnedOrders = metrics.returnedOrders || 0;
            refundedReturns = metrics.refundedReturns || 0;
        } else {
            // Compatibility path for lightweight repository doubles.
            [counts, revenue, refunds, newCustomers] = await runWithConcurrency([
                () => this.analyticsRepository.getOrderCounts(from, to),
                () => this.analyticsRepository.getRevenueMetrics(from, to),
                () => this.analyticsRepository.getRefundsTotal(from, to),
                () => this.analyticsRepository.getNewCustomers(from, to),
            ], 2);
        }

        const netRevenue = round2(revenue.grossRevenue - refunds);
        const averageOrderValue =
            revenue.qualifyingOrders > 0 ? round2(revenue.grossRevenue / revenue.qualifyingOrders) : 0;

        return {
            // Order counts (ALL orders)
            totalOrders: counts.totalOrders,
            pendingOrders: counts.pendingOrders,
            newOrders: counts.newOrders || 0,
            processingOrders: counts.processingOrders || 0,
            awaitingPaymentOrders: counts.awaitingPaymentOrders,
            awaitingPaymentAmount: round2(counts.awaitingPaymentAmount),
            shippedOrders: counts.shippedOrders,
            completedOrders: counts.completedOrders,
            cancelledOrders: counts.cancelledOrders,
            // Revenue metrics (qualifying orders only)
            qualifyingOrders: revenue.qualifyingOrders,
            grossRevenue: round2(revenue.grossRevenue),
            refunds: round2(refunds),
            netRevenue,
            revenue: netRevenue,
            itemsSold: revenue.itemsSold,
            averageOrderValue,
            newCustomers,
            returnedOrders,
            refundedReturns,
        };
    }

    async execute({ from, to, previousFrom, previousTo, compare }) {
        try {
            const [current, catalog] = await runWithConcurrency([
                () => this.buildWindow(from, to),
                () => this.analyticsRepository.getCatalogCounts(),
            ], 2);

            const result = {
                range: { from: from.toISOString(), to: to.toISOString(), tz: 'Asia/Kolkata' },
                current: {
                    ...current,
                    customers: catalog.customers,
                    products: catalog.products,
                },
            };

            if (compare) {
                const previous = await this.buildWindow(previousFrom, previousTo);
                // Catalog totals are point-in-time; the previous window reuses
                // the same global counts so their change is null.
                const change = {};
                for (const key of Object.keys(current)) {
                    change[key] = percentChange(current[key], previous[key]);
                }
                change.customers = null;
                change.products = null;

                result.previous = {
                    ...previous,
                    customers: catalog.customers,
                    products: catalog.products,
                };
                result.change = change;
            }

            return result;
        } catch (error) {
            logger.error('[ANALYTICS_SUMMARY_ERROR]', { errorMessage: error.message });
            throw error;
        }
    }
}

export default GetSummaryUseCase;