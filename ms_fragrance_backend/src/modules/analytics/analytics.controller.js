import { parseAnalyticsQuery } from './analytics.validator.js';
import { resolveRange } from './date-range.js';
import { logger } from '../../shared/logging/logger.js';
import { createAnalyticsCache } from './analytics.cache.js';
import { config } from '../../config/env.js';

/**
 * Analytics controller — Presentation layer for the admin analytics endpoints.
 * Mirrors the orders/returns controllers: 400 on invalid input (ValidationError),
 * 500 with a generic `{ error }` on failure, internals never leaked.
 *
 * Successful responses are cached per process (see analytics.cache.js). Errors
 * are never cached.
 */

function normalizeQueryValue(value) {
    if (Array.isArray(value)) return value.map(normalizeQueryValue);

    if (value && typeof value === 'object') {
        return Object.keys(value).sort().reduce((result, key) => {
            result[key] = normalizeQueryValue(value[key]);
            return result;
        }, {});
    }

    return typeof value === 'string' ? value.trim() : value;
}

function buildCacheKey(endpoint, query, storeId = config.tenant.fallbackStoreId) {
    // Tenant first (P0-08): tenants must never share cached dashboards.
    // Routes are admin-only; keep that scope explicit in the key in case a
    // non-admin analytics endpoint is added later.
    return `${storeId}:${endpoint}:${JSON.stringify(normalizeQueryValue(query || {}))}:admin`;
}

function createAnalyticsController({
    getSummaryUseCase,
    getRevenueUseCase,
    getOrderStatusUseCase,
    getCustomersUseCase,
    getProductsUseCase,
    getRefundsUseCase,
    cache = createAnalyticsCache(),
}) {
    function resolve(req) {
        const parsed = parseAnalyticsQuery(req.query);
        const window = resolveRange(parsed);
        return { parsed, window };
    }

    async function respondCached(req, res, { endpoint, action, logEvent, fallbackMessage }) {
        let parsed;
        let window;
        try {
            ({ parsed, window } = resolve(req));
        } catch (error) {
            if (error.statusCode === 400) return res.status(400).json({ error: error.message });
            throw error;
        }

        const key = buildCacheKey(endpoint, req.query, req.store?.id);
        const cached = cache.get(key);
        if (cached !== undefined) {
            return res.json(cached);
        }

        try {
            const result = await action({ parsed, window });
            cache.set(key, result);
            return res.json(result);
        } catch (error) {
            logger.error(logEvent, { errorMessage: error.message });
            const statusCode = error.statusCode || 500;
            const message = error.isOperational ? error.message : fallbackMessage;
            return res.status(statusCode).json({ error: message });
        }
    }

    return {
        summary(req, res) {
            return respondCached(req, res, {
                endpoint: 'summary',
                action: ({ parsed, window }) => getSummaryUseCase.execute({ ...window, compare: parsed.compare }),
                logEvent: '[ANALYTICS_SUMMARY_ERROR]',
                fallbackMessage: 'Failed to build analytics summary',
            });
        },

        revenue(req, res) {
            return respondCached(req, res, {
                endpoint: 'revenue',
                action: ({ parsed, window }) => getRevenueUseCase.execute({
                    from: window.from,
                    to: window.to,
                    previousFrom: window.previousFrom,
                    previousTo: window.previousTo,
                    granularity: parsed.granularity,
                    compare: parsed.compare,
                }),
                logEvent: '[ANALYTICS_REVENUE_ERROR]',
                fallbackMessage: 'Failed to build revenue series',
            });
        },

        orderStatus(req, res) {
            return respondCached(req, res, {
                endpoint: 'order-status',
                action: ({ window }) => getOrderStatusUseCase.execute({ from: window.from, to: window.to }),
                logEvent: '[ANALYTICS_ORDER_STATUS_ERROR]',
                fallbackMessage: 'Failed to build order status analytics',
            });
        },

        customers(req, res) {
            return respondCached(req, res, {
                endpoint: 'customers',
                action: ({ parsed, window }) => getCustomersUseCase.execute({
                    from: window.from,
                    to: window.to,
                    previousFrom: window.previousFrom,
                    previousTo: window.previousTo,
                    granularity: parsed.granularity,
                    limit: parsed.limit,
                    compare: parsed.compare,
                }),
                logEvent: '[ANALYTICS_CUSTOMERS_ERROR]',
                fallbackMessage: 'Failed to build customer analytics',
            });
        },

        products(req, res) {
            return respondCached(req, res, {
                endpoint: 'products',
                action: ({ parsed, window }) => getProductsUseCase.execute({
                    from: window.from,
                    to: window.to,
                    limit: parsed.limit,
                    lowStockThreshold: parsed.lowStockThreshold,
                }),
                logEvent: '[ANALYTICS_PRODUCTS_ERROR]',
                fallbackMessage: 'Failed to build product analytics',
            });
        },

        refunds(req, res) {
            return respondCached(req, res, {
                endpoint: 'refunds',
                action: ({ window }) => getRefundsUseCase.execute({ from: window.from, to: window.to }),
                logEvent: '[ANALYTICS_REFUNDS_ERROR]',
                fallbackMessage: 'Failed to build refund analytics',
            });
        },
    };
}

export { createAnalyticsController, buildCacheKey };
