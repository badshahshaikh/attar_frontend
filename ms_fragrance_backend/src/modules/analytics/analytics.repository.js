import { logger } from '../../shared/logging/logger.js';
import { config } from '../../config/env.js';
import { getCurrentStoreId } from '../../shared/database/tenant-context.js';

// Tenant scope (P0-08): every aggregate is filtered by the ALS store
// (appended last: window queries $3, no-window $1, threshold-only $2) and
// joins also match store_id. The qualifying-order rule below is unchanged.
const currentStoreId = () => getCurrentStoreId() ?? config.tenant.fallbackStoreId;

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
 * `orders.total` is the payable order amount: subtotal - discount + shipping
 * + tax. Revenue therefore includes shipping and tax and reflects discounts.
 * Net revenue  = SUM(total) of qualifying orders in the window
 *                minus SUM(return_refunds.amount) whose refunded_at is in window.
 * Gross revenue = SUM(total) of qualifying orders (before refunds).
 * Average order value = gross qualifying revenue / qualifying order count
 *                (0 when there are no qualifying orders).
 *
 * Unpaid orders are never revenue; cancelled orders are excluded even if a
 * payment was captured (treated as a data-entry correction). Refunds are
 * subtracted in the period the refund was recorded (refunded_at), which may
 * differ from the sale period.
 * The revenue series endpoint uses the same QUALIFYING_ORDER_SQL, so its daily
 * points sum to the summary's grossRevenue for the same window.
 *
 * ── Order-status definitions (summary) ─────────────────────────────────────
 * All counts are over the window (created_at in [from, to)):
 *   totalOrders           — every order in the window.
 *   newOrders             — status = 'placed' (any payment state).
 *   processingOrders      — status IN ('confirmed','packed') (any payment state).
 *   pendingOrders         — PAID orders awaiting fulfilment:
 *                           payment_status = 'paid'
 *                           AND status IN ('placed','confirmed','packed').
 *   awaitingPaymentOrders — unpaid, non-cancelled orders (money still due):
 *                           payment_status = 'unpaid' AND status <> 'cancelled'.
 *   awaitingPaymentAmount — SUM(total) of the awaitingPayment orders.
 *   shippedOrders         — status = 'shipped' (any payment state).
 *   completedOrders       — status = 'delivered' (any payment state).
 *   cancelledOrders       — status = 'cancelled' (any payment state).
 * pendingOrders and awaitingPaymentOrders are mutually exclusive by
 * payment_status; cancelled orders are never awaiting payment.
 */

// The one and only definition of a qualifying order. Keep this as a bare
// boolean SQL fragment (no leading WHERE/AND) so callers can AND it in.
const QUALIFYING_ORDER_SQL = `payment_status = 'paid' AND status <> 'cancelled'`;

// Alias-qualified variant for queries that JOIN other status-bearing tables
// (users.status, products.status): bare `status` is ambiguous there.
function qualifyingOrderSql(alias) {
    return alias
        ? `${alias}.payment_status = 'paid' AND ${alias}.status <> 'cancelled'`
        : QUALIFYING_ORDER_SQL;
}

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
         *
         * Definitions (window = created_at in [from, to)):
         *   totalOrders          — every order in the window.
         *   pendingOrders        — PAID orders awaiting fulfilment:
         *                          payment_status = 'paid'
         *                          AND status IN ('placed','confirmed','packed').
         *   awaitingPaymentOrders— unpaid, non-cancelled orders (money still due):
         *                          payment_status = 'unpaid' AND status <> 'cancelled'.
         *   awaitingPaymentAmount— SUM(total) of those awaitingPayment orders.
         *   shippedOrders        — status = 'shipped' (any payment state).
         *   completedOrders      — status = 'delivered' (any payment state).
         *   cancelledOrders      — status = 'cancelled' (any payment state).
         *
         * pendingOrders and awaitingPaymentOrders are mutually exclusive by
         * payment_status. shipped/completed/cancelled may overlap with
         * awaitingPayment only where the data allows it (an unpaid order that
         * was shipped/completed); cancelled orders are never awaiting payment.
         */
        async getOrderCounts(from, to) {
            const sql = `
                SELECT
                    COUNT(*)::int AS total_orders,
                    COUNT(*) FILTER (
                        WHERE payment_status = 'paid'
                          AND status IN ('placed','confirmed','packed')
                    )::int AS pending_orders,
                    COUNT(*) FILTER (WHERE status = 'placed')::int AS new_orders,
                    COUNT(*) FILTER (WHERE status IN ('confirmed','packed'))::int AS processing_orders,
                    COUNT(*) FILTER (
                        WHERE payment_status = 'unpaid' AND status <> 'cancelled'
                    )::int AS awaiting_payment_orders,
                    COALESCE(SUM(total) FILTER (
                        WHERE payment_status = 'unpaid' AND status <> 'cancelled'
                    ), 0)::numeric AS awaiting_payment_amount,
                    COUNT(*) FILTER (WHERE status = 'shipped')::int AS shipped_orders,
                    COUNT(*) FILTER (WHERE status = 'delivered')::int AS completed_orders,
                    COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled_orders
                FROM public.orders
                WHERE created_at >= $1 AND created_at < $2 AND store_id = $3
            `;
            try {
                const result = await query(sql, [from.toISOString(), to.toISOString(), currentStoreId()]);
                const row = result.rows[0] || {};
                return {
                    totalOrders: toNumber(row.total_orders),
                    pendingOrders: toNumber(row.pending_orders),
                    newOrders: toNumber(row.new_orders),
                    processingOrders: toNumber(row.processing_orders),
                    awaitingPaymentOrders: toNumber(row.awaiting_payment_orders),
                    awaitingPaymentAmount: toNumber(row.awaiting_payment_amount),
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
         * Summary-card metrics in one round trip: operational order counts,
         * qualifying revenue/orders/items, refunds and new customers. The
         * individual methods below remain available for focused use/tests, but
         * the dashboard summary uses this single aggregate to avoid four
         * concurrent connections per window.
         */
        async getSummaryMetrics(from, to) {
            const sql = `
                SELECT
                    COUNT(*)::int AS total_orders,
                    COUNT(*) FILTER (
                        WHERE payment_status = 'paid'
                          AND status IN ('placed','confirmed','packed')
                    )::int AS pending_orders,
                    COUNT(*) FILTER (WHERE status = 'placed')::int AS new_orders,
                    COUNT(*) FILTER (WHERE status IN ('confirmed','packed'))::int AS processing_orders,
                    COUNT(*) FILTER (
                        WHERE payment_status = 'unpaid' AND status <> 'cancelled'
                    )::int AS awaiting_payment_orders,
                    COALESCE(SUM(total) FILTER (
                        WHERE payment_status = 'unpaid' AND status <> 'cancelled'
                    ), 0)::numeric AS awaiting_payment_amount,
                    COUNT(*) FILTER (WHERE status = 'shipped')::int AS shipped_orders,
                    COUNT(*) FILTER (WHERE status = 'delivered')::int AS completed_orders,
                    COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled_orders,
                    COALESCE(SUM(total) FILTER (
                        WHERE ${QUALIFYING_ORDER_SQL}
                    ), 0)::numeric AS gross_revenue,
                    COUNT(*) FILTER (
                        WHERE ${QUALIFYING_ORDER_SQL}
                    )::int AS qualifying_orders,
                    (
                        SELECT COALESCE(SUM(oi.quantity), 0)::int
                        FROM public.order_items oi
                        JOIN public.orders o2 ON o2.id = oi.order_id AND o2.store_id = oi.store_id
                        WHERE o2.created_at >= $1 AND o2.created_at < $2 AND o2.store_id = $3
                          AND ${qualifyingOrderSql('o2')}
                    ) AS items_sold,
                    (
                        SELECT COALESCE(SUM(amount), 0)::numeric
                        FROM public.return_refunds
                        WHERE refunded_at >= $1 AND refunded_at < $2 AND store_id = $3
                    ) AS refunds_total,
                    (
                        SELECT COUNT(*)::int
                        FROM public.users
                        WHERE role = 'customer'
                          AND created_at >= $1 AND created_at < $2 AND store_id = $3
                    ) AS new_customers,
                    (
                        SELECT COUNT(DISTINCT order_id)::int
                        FROM public.returns
                        WHERE status IN ('received','refund_pending','refunded')
                          AND created_at >= $1 AND created_at < $2 AND store_id = $3
                    ) AS returned_orders,
                    (
                        SELECT COUNT(*)::int
                        FROM public.return_refunds
                        WHERE refunded_at >= $1 AND refunded_at < $2 AND store_id = $3
                    ) AS refunded_returns
                FROM public.orders
                WHERE created_at >= $1 AND created_at < $2 AND store_id = $3
            `;
            try {
                const result = await query(sql, [from.toISOString(), to.toISOString(), currentStoreId()]);
                const row = result.rows[0] || {};
                return {
                    orderCounts: {
                        totalOrders: toNumber(row.total_orders),
                        pendingOrders: toNumber(row.pending_orders),
                        newOrders: toNumber(row.new_orders),
                        processingOrders: toNumber(row.processing_orders),
                        awaitingPaymentOrders: toNumber(row.awaiting_payment_orders),
                        awaitingPaymentAmount: toNumber(row.awaiting_payment_amount),
                        shippedOrders: toNumber(row.shipped_orders),
                        completedOrders: toNumber(row.completed_orders),
                        cancelledOrders: toNumber(row.cancelled_orders),
                    },
                    revenueMetrics: {
                        grossRevenue: toNumber(row.gross_revenue),
                        qualifyingOrders: toNumber(row.qualifying_orders),
                        itemsSold: toNumber(row.items_sold),
                    },
                    refundsTotal: toNumber(row.refunds_total),
                    newCustomers: toNumber(row.new_customers),
                    returnedOrders: toNumber(row.returned_orders),
                    refundedReturns: toNumber(row.refunded_returns),
                };
            } catch (error) {
                logger.error('[ANALYTICS_SUMMARY_METRICS_ERROR]', { errorMessage: error.message });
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
                        JOIN public.orders o2 ON o2.id = oi.order_id AND o2.store_id = oi.store_id
                        WHERE o2.created_at >= $1 AND o2.created_at < $2 AND o2.store_id = $3
                          AND ${qualifyingOrderSql('o2')}
                    ) AS items_sold
                FROM public.orders
                WHERE created_at >= $1 AND created_at < $2 AND store_id = $3
                  AND ${QUALIFYING_ORDER_SQL}
            `;
            try {
                const result = await query(sql, [from.toISOString(), to.toISOString(), currentStoreId()]);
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
                WHERE refunded_at >= $1 AND refunded_at < $2 AND store_id = $3
            `;
            try {
                const result = await query(sql, [from.toISOString(), to.toISOString(), currentStoreId()]);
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
                  AND created_at >= $1 AND created_at < $2 AND store_id = $3
            `;
            try {
                const result = await query(sql, [from.toISOString(), to.toISOString(), currentStoreId()]);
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
                    (SELECT COUNT(*)::int FROM public.users WHERE role = 'customer' AND store_id = $1) AS customers,
                    (SELECT COUNT(*)::int FROM public.products WHERE store_id = $1) AS products
            `;
            try {
                const result = await query(sql, [currentStoreId()]);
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
         * Daily qualifying gross revenue, refund amounts, net revenue and
         * order counts within the window. Refunds are attributed to the IST day
         * on which they were recorded, matching the summary's reporting rule.
         */
        async getRevenueDaily(from, to) {
            const sql = `
                WITH sales_by_day AS (
                    SELECT
                        to_char(created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day,
                        COALESCE(SUM(total), 0)::numeric AS gross_revenue,
                        COUNT(*)::int AS orders
                    FROM public.orders
                    WHERE created_at >= $1 AND created_at < $2 AND store_id = $3
                      AND ${QUALIFYING_ORDER_SQL}
                    GROUP BY 1
                ),
                refunds_by_day AS (
                    SELECT
                        to_char(refunded_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day,
                        COALESCE(SUM(amount), 0)::numeric AS refunds
                    FROM public.return_refunds
                    WHERE refunded_at >= $1 AND refunded_at < $2 AND store_id = $3
                    GROUP BY 1
                )
                SELECT
                    COALESCE(s.day, r.day) AS day,
                    COALESCE(s.gross_revenue, 0)::numeric AS gross_revenue,
                    COALESCE(r.refunds, 0)::numeric AS refunds,
                    (COALESCE(s.gross_revenue, 0) - COALESCE(r.refunds, 0))::numeric AS net_revenue,
                    COALESCE(s.orders, 0)::int AS orders
                FROM sales_by_day s
                FULL OUTER JOIN refunds_by_day r ON r.day = s.day
                ORDER BY day
            `;
            try {
                const result = await query(sql, [from.toISOString(), to.toISOString(), currentStoreId()]);
                return result.rows.map((row) => ({
                    day: row.day,
                    revenue: toNumber(row.gross_revenue ?? row.revenue),
                    grossRevenue: toNumber(row.gross_revenue ?? row.revenue),
                    refunds: toNumber(row.refunds),
                    netRevenue: toNumber(row.net_revenue ?? row.gross_revenue ?? row.revenue),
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
                WHERE created_at >= $1 AND created_at < $2 AND store_id = $3
                GROUP BY status
                ORDER BY status
            `;
            try {
                const result = await query(sql, [from.toISOString(), to.toISOString(), currentStoreId()]);
                return result.rows.map((row) => ({
                    status: row.status,
                    count: toNumber(row.count),
                }));
            } catch (error) {
                logger.error('[ANALYTICS_ORDER_STATUS_ERROR]', { errorMessage: error.message });
                throw error;
            }
        },

        // ── Customers ───────────────────────────────────────────────────────
        // Guest orders (user_id IS NULL) are excluded from every customer metric.

        /** Daily new-customer counts (IST day) for the growth series. */
        async getNewCustomersDaily(from, to) {
            const sql = `
                SELECT
                    to_char(created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day,
                    COUNT(*)::int AS new
                FROM public.users
                WHERE role = 'customer'
                  AND created_at >= $1 AND created_at < $2 AND store_id = $3
                GROUP BY 1
                ORDER BY 1
            `;
            try {
                const result = await query(sql, [from.toISOString(), to.toISOString(), currentStoreId()]);
                return result.rows.map((row) => ({ day: row.day, new: toNumber(row.new) }));
            } catch (error) {
                logger.error('[ANALYTICS_NEW_CUSTOMERS_DAILY_ERROR]', { errorMessage: error.message });
                throw error;
            }
        },

        /**
         * First-time vs repeat buyers among customers with a qualifying order in
         * the window. Repeat = a qualifying order before the window OR 2+ in it.
         */
        async getCustomerBuyerStats(from, to) {
            const sql = `
                WITH window_orders AS (
                    SELECT user_id, COUNT(*)::int AS in_window
                    FROM public.orders
                    WHERE created_at >= $1 AND created_at < $2 AND store_id = $3
                      AND user_id IS NOT NULL
                      AND ${QUALIFYING_ORDER_SQL}
                    GROUP BY user_id
                ),
                prior AS (
                    SELECT DISTINCT user_id
                    FROM public.orders
                    WHERE created_at < $1 AND store_id = $3
                      AND user_id IS NOT NULL
                      AND ${QUALIFYING_ORDER_SQL}
                )
                SELECT
                    COUNT(*)::int AS buyers,
                    COUNT(*) FILTER (WHERE w.in_window >= 2 OR p.user_id IS NOT NULL)::int AS repeat_buyers,
                    COUNT(*) FILTER (WHERE w.in_window = 1 AND p.user_id IS NULL)::int AS first_time_buyers
                FROM window_orders w
                LEFT JOIN prior p ON p.user_id = w.user_id
            `;
            try {
                const result = await query(sql, [from.toISOString(), to.toISOString(), currentStoreId()]);
                const row = result.rows[0] || {};
                return {
                    buyers: toNumber(row.buyers),
                    repeatBuyers: toNumber(row.repeat_buyers),
                    firstTimeBuyers: toNumber(row.first_time_buyers),
                };
            } catch (error) {
                logger.error('[ANALYTICS_CUSTOMER_BUYER_STATS_ERROR]', { errorMessage: error.message });
                throw error;
            }
        },

        /** Top customers by qualifying revenue within the window. */
        async getTopCustomers(from, to, limit) {
            const sql = `
                SELECT
                    o.user_id AS customer_id,
                    u.full_name AS name,
                    COUNT(*)::int AS orders,
                    COALESCE(SUM(o.total), 0)::numeric AS revenue
                FROM public.orders o
                JOIN public.users u ON u.id = o.user_id AND u.store_id = o.store_id
                WHERE o.created_at >= $1 AND o.created_at < $2 AND o.store_id = $3
                  AND o.user_id IS NOT NULL
                  AND ${qualifyingOrderSql('o')}
                GROUP BY o.user_id, u.full_name
                ORDER BY orders DESC, revenue DESC, o.user_id ASC
                LIMIT $4
            `;
            try {
                const result = await query(sql, [from.toISOString(), to.toISOString(), currentStoreId(), limit]);
                return result.rows.map((row) => ({
                    customerId: Number(row.customer_id),
                    name: row.name || `Customer #${row.customer_id}`,
                    orders: toNumber(row.orders),
                    revenue: toNumber(row.revenue),
                }));
            } catch (error) {
                logger.error('[ANALYTICS_TOP_CUSTOMERS_ERROR]', { errorMessage: error.message });
                throw error;
            }
        },

        // ── Products ────────────────────────────────────────────────────────
        // Product metrics use order_items joined to qualifying orders. Category
        // comes from products.category only (never fragrance-specific fields),
        // so it works for any future category taxonomy.

        /** Best- or worst-selling products by quantity in qualifying orders. */
        async getProductSales(from, to, { limit, order }) {
            const direction = order === 'asc' ? 'ASC' : 'DESC';
            const revenueDirection = order === 'asc' ? 'ASC' : 'DESC';
            const sql = `
                WITH sales AS (
                    SELECT
                        oi.product_id,
                        MAX(oi.product_name) AS name,
                        SUM(oi.quantity)::int AS quantity,
                        COALESCE(SUM(oi.line_total), 0)::numeric AS revenue
                    FROM public.order_items oi
                    JOIN public.orders o ON o.id = oi.order_id AND o.store_id = oi.store_id
                    WHERE o.created_at >= $1 AND o.created_at < $2 AND o.store_id = $3
                      AND ${qualifyingOrderSql('o')}
                    GROUP BY oi.product_id
                )
                SELECT
                    COALESCE(p.id, s.product_id) AS product_id,
                    COALESCE(s.name, p.name, 'Unknown') AS name,
                    COALESCE(s.quantity, 0)::int AS quantity,
                    COALESCE(s.revenue, 0)::numeric AS revenue
                FROM public.products p
                FULL OUTER JOIN sales s ON s.product_id = p.id AND p.store_id = $3
                ORDER BY quantity ${direction}, revenue ${revenueDirection}, product_id ASC NULLS LAST
                LIMIT $4
            `;
            try {
                const result = await query(sql, [from.toISOString(), to.toISOString(), currentStoreId(), limit]);
                return result.rows.map((row) => ({
                    productId: row.product_id === null ? null : Number(row.product_id),
                    name: row.name || 'Unknown',
                    quantity: toNumber(row.quantity),
                    revenue: toNumber(row.revenue),
                }));
            } catch (error) {
                logger.error('[ANALYTICS_PRODUCT_SALES_ERROR]', { errorMessage: error.message });
                throw error;
            }
        },

        /** Units and revenue by product category (Uncategorized when deleted). */
        async getCategorySales(from, to) {
            const sql = `
                SELECT
                    COALESCE(p.category, 'Uncategorized') AS category,
                    SUM(oi.quantity)::int AS quantity,
                    COALESCE(SUM(oi.line_total), 0)::numeric AS revenue
                FROM public.order_items oi
                JOIN public.orders o ON o.id = oi.order_id AND o.store_id = oi.store_id
                LEFT JOIN public.products p ON p.id = oi.product_id AND p.store_id = oi.store_id
                WHERE o.created_at >= $1 AND o.created_at < $2 AND o.store_id = $3
                  AND ${qualifyingOrderSql('o')}
                GROUP BY 1
                ORDER BY quantity DESC, revenue DESC, category ASC
            `;
            try {
                const result = await query(sql, [from.toISOString(), to.toISOString(), currentStoreId()]);
                return result.rows.map((row) => ({
                    category: row.category || 'Uncategorized',
                    quantity: toNumber(row.quantity),
                    revenue: toNumber(row.revenue),
                }));
            } catch (error) {
                logger.error('[ANALYTICS_CATEGORY_SALES_ERROR]', { errorMessage: error.message });
                throw error;
            }
        },

        /** Current low-stock products (0 < stock_quantity <= threshold). */
        async getLowStock(threshold) {
            const sql = `
                SELECT id, name, stock_quantity, in_stock
                FROM public.products
                WHERE stock_quantity > 0 AND stock_quantity <= $1 AND store_id = $2
                ORDER BY stock_quantity ASC, id ASC
            `;
            try {
                const result = await query(sql, [threshold, currentStoreId()]);
                return result.rows.map((row) => ({
                    productId: Number(row.id),
                    name: row.name,
                    stockQuantity: toNumber(row.stock_quantity),
                    inStock: row.in_stock === true,
                }));
            } catch (error) {
                logger.error('[ANALYTICS_LOW_STOCK_ERROR]', { errorMessage: error.message });
                throw error;
            }
        },

        /** Current out-of-stock products (in_stock = false OR stock_quantity = 0). */
        async getOutOfStock() {
            const sql = `
                SELECT id, name, stock_quantity, in_stock
                FROM public.products
                WHERE (in_stock = false OR stock_quantity = 0) AND store_id = $1
                ORDER BY name ASC, id ASC
            `;
            try {
                const result = await query(sql, [currentStoreId()]);
                return result.rows.map((row) => ({
                    productId: Number(row.id),
                    name: row.name,
                    stockQuantity: toNumber(row.stock_quantity),
                    inStock: row.in_stock === true,
                }));
            } catch (error) {
                logger.error('[ANALYTICS_OUT_OF_STOCK_ERROR]', { errorMessage: error.message });
                throw error;
            }
        },

        // ── Refunds ─────────────────────────────────────────────────────────

        /** Refund total + count by refunded_at within the window. */
        async getRefunds(from, to) {
            const sql = `
                SELECT
                    COALESCE(SUM(amount), 0)::numeric AS total,
                    COUNT(*)::int AS count
                FROM public.return_refunds
                WHERE refunded_at >= $1 AND refunded_at < $2 AND store_id = $3
            `;
            try {
                const result = await query(sql, [from.toISOString(), to.toISOString(), currentStoreId()]);
                const row = result.rows[0] || {};
                return { total: toNumber(row.total), count: toNumber(row.count) };
            } catch (error) {
                logger.error('[ANALYTICS_REFUNDS_ERROR]', { errorMessage: error.message });
                throw error;
            }
        },
    };
}

export { createAnalyticsRepository, QUALIFYING_ORDER_SQL, qualifyingOrderSql };