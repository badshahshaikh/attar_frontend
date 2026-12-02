import { logger } from '../../shared/logging/logger.js';

/**
 * analytics.repository.js — Read-only aggregate queries for the admin
 * analytics dashboard.
 *
 * Conventions mirrored from the other repositories:
 * - Parameterized queries only; no identifier is ever interpolated.
 * - Single aggregate statement per metric (no N+1).
 * - Never selects `password_hash` or any auth material.
 *
 * ── Revenue rule (single source of truth) ──────────────────────────────────
 * A "qualifying order" is one that counts toward revenue, qualifying-order
 * count, items sold and average order value. The predicate lives in ONE place,
 * QUALIFYING_ORDER_SQL, so the business rule can be changed in one edit.
 * Order-status counts (total/pending/shipped/completed/cancelled) are computed
 * separately over ALL orders and are NOT restricted by this rule.
 *
 * Default rule: an order is qualifying when it has been paid AND is not
 * cancelled:
 *
 *     payment_status = 'paid' AND status <> 'cancelled'
 *
 * Net revenue  = SUM(total) of qualifying orders in the window
 *                minus SUM(return_refunds.amount) whose refunded_at is in window.
 * Gross revenue = SUM(total) of qualifying orders (before refunds).
 * Average order value = gross qualifying revenue / qualifying order count
 *                (0 when there are no qualifying orders).
 *
 * Rationale: `orders.total` already equals subtotal + shipping (there is no
 * tax/discount column), so no further adjustment is needed. Unpaid orders are
 * never revenue; cancelled orders are excluded even if a payment was captured
 * (treated as a data-entry correction). Refunds are subtracted in the period
 * the refund was recorded (refunded_at), which may differ from the sale period.
 * The revenue series endpoint uses the same QUALIFYING_ORDER_SQL, so its daily
 * points sum to the summary's grossRevenue for the same window.
 */

// The one and only definition of a qualifying order. Keep this as a bare
// boolean SQL fragment (no leading WHERE/AND) so callers can AND it in.
const QUALIFYING_ORDER_SQL = `payment_status = 'paid' AND status <> 'cancelled'`;

function toNumber(value) {
    if (value === null || value === undefined) return 0;
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
}

function createAnalyticsRepository({ query }) {
    return {
        /**
         * Order-status counts from ALL orders in the window (operational view).
         * Not restricted to paid orders: cancelled and unpaid-pending orders are
         * counted here even though they never contribute to revenue.
         */
        async getOrderCounts(from, to) {
            const sql = `
                SELECT
                    COUNT(*)::int AS total_orders,
                    COUNT(*) FILTER (WHERE status IN ('placed','confirmed','packed'))::int AS pending_orders,
                    COUNT(*) FILTER (WHERE status = 'shipped')::int AS shipped_orders,
                    COUNT(*) FILTER (WHERE status = 'delivered')::int AS completed_orders,
                    COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled_orders
                FROM public.orders
                WHERE created_at >= $1 AND created_at < $2
            `;
            try {
                const result = await query(sql, [from.toISOString(), to.toISOString()]);
                const row = result.rows[0] || {};
                return {
                    totalOrders: toNumber(row.total_orders),
                    pendingOrders: toNumber(row.pending_orders),
                    shippedOrders: toNumber(row.shipped_orders),
                    completedOrders: toNumber(row.completed_orders),
                    cancelledOrders: toNumber(row.cancelled_orders),
                };
            } catch (error) {
                logger.error('[ANALYTICS_ORDER_COUNTS_ERROR]', { errorMessage: error.message });
                throw error;
            }
        },

        /**
         * Revenue metrics from QUALIFYING orders only (see QUALIFYING_ORDER_SQL):
         * gross revenue, qualifying order count and items sold. Average order
         * value is derived by the use case (gross / qualifying, 0 when none).
         */
        async getRevenueMetrics(from, to) {
            const sql = `
                SELECT
                    COALESCE(SUM(total), 0)::numeric AS gross_revenue,
                    COUNT(*)::int AS qualifying_orders,
                    (
                        SELECT COALESCE(SUM(oi.quantity), 0)::int
                        FROM public.order_items oi
                        JOIN public.orders o2 ON o2.id = oi.order_id
                        WHERE o2.created_at >= $1 AND o2.created_at < $2
                          AND ${QUALIFYING_ORDER_SQL}
                    ) AS items_sold
                FROM public.orders
                WHERE created_at >= $1 AND created_at < $2
                  AND ${QUALIFYING_ORDER_SQL}
            `;
            try {
                const result = await query(sql, [from.toISOString(), to.toISOString()]);
                const row = result.rows[0] || {};
                return {
                    grossRevenue: toNumber(row.gross_revenue),
                    qualifyingOrders: toNumber(row.qualifying_orders),
                    itemsSold: toNumber(row.items_sold),
                };
            } catch (error) {
                logger.error('[ANALYTICS_REVENUE_METRICS_ERROR]', { errorMessage: error.message });
                throw error;
            }
        },

        /** Sum of manual refunds recorded within the window. */
        async getRefundsTotal(from, to) {
            const sql = `
                SELECT COALESCE(SUM(amount), 0)::numeric AS total
                FROM public.return_refunds
                WHERE refunded_at >= $1 AND refunded_at < $2
            `;
            try {
                const result = await query(sql, [from.toISOString(), to.toISOString()]);
                return toNumber(result.rows[0]?.total);
            } catch (error) {
                logger.error('[ANALYTICS_REFUNDS_ERROR]', { errorMessage: error.message });
                throw error;
            }
        },

        /** Count of customer accounts created within the window. */
        async getNewCustomers(from, to) {
            const sql = `
                SELECT COUNT(*)::int AS total
                FROM public.users
                WHERE role = 'customer'
                  AND created_at >= $1 AND created_at < $2
            `;
            try {
                const result = await query(sql, [from.toISOString(), to.toISOString()]);
                return toNumber(result.rows[0]?.total);
            } catch (error) {
                logger.error('[ANALYTICS_NEW_CUSTOMERS_ERROR]', { errorMessage: error.message });
                throw error;
            }
        },

        /** Point-in-time catalog counts (not windowed). */
        async getCatalogCounts() {
            const sql = `
                SELECT
                    (SELECT COUNT(*)::int FROM public.users WHERE role = 'customer') AS customers,
                    (SELECT COUNT(*)::int FROM public.products) AS products
            `;
            try {
                const result = await query(sql, []);
                const row = result.rows[0] || {};
                return {
                    customers: toNumber(row.customers),
                    products: toNumber(row.products),
                };
            } catch (error) {
                logger.error('[ANALYTICS_CATALOG_COUNTS_ERROR]', { errorMessage: error.message });
                throw error;
            }
        },

        /**
         * Daily qualifying revenue + order counts within the window.
         * Bucketing to week/month/year is done in the use case so the
         * zero-fill and bucket keys stay in one place.
         */
        async getRevenueDaily(from, to) {
            const sql = `
                SELECT
                    to_char(created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day,
                    COALESCE(SUM(total), 0)::numeric AS revenue,
                    COUNT(*)::int AS orders
                FROM public.orders
                WHERE created_at >= $1 AND created_at < $2
                  AND ${QUALIFYING_ORDER_SQL}
                GROUP BY 1
                ORDER BY 1
            `;
            try {
                const result = await query(sql, [from.toISOString(), to.toISOString()]);
                return result.rows.map((row) => ({
                    day: row.day,
                    revenue: toNumber(row.revenue),
                    orders: toNumber(row.orders),
                }));
            } catch (error) {
                logger.error('[ANALYTICS_REVENUE_SERIES_ERROR]', { errorMessage: error.message });
                throw error;
            }
        },

        /** Order counts grouped by status across ALL orders in the window. */
        async getOrderStatusCounts(from, to) {
            const sql = `
                SELECT status, COUNT(*)::int AS count
                FROM public.orders
                WHERE created_at >= $1 AND created_at < $2
                GROUP BY status
                ORDER BY status
            `;
            try {
                const result = await query(sql, [from.toISOString(), to.toISOString()]);
                return result.rows.map((row) => ({
                    status: row.status,
                    count: toNumber(row.count),
                }));
            } catch (error) {
                logger.error('[ANALYTICS_ORDER_STATUS_ERROR]', { errorMessage: error.message });
                throw error;
            }
        },
    };
}

export { createAnalyticsRepository, QUALIFYING_ORDER_SQL };