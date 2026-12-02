import { parseAnalyticsQuery } from './analytics.validator.js';
import { resolveRange } from './date-range.js';
import { logger } from '../../shared/logging/logger.js';

/**
 * Analytics controller — Presentation layer for the admin analytics endpoints.
 * Mirrors the orders/returns controllers: 400 on invalid input (ValidationError),
 * 500 with a generic `{ error }` on failure, internals never leaked.
 */
function createAnalyticsController({
    getSummaryUseCase,
    getRevenueUseCase,
    getOrderStatusUseCase,
    getCustomersUseCase,
    getProductsUseCase,
    getRefundsUseCase,
}) {
    function resolve(req) {
        const parsed = parseAnalyticsQuery(req.query);
        const window = resolveRange(parsed);
        return { parsed, window };
    }

    return {
        async summary(req, res) {
            let parsed;
            let window;
            try {
                ({ parsed, window } = resolve(req));
            } catch (error) {
                if (error.statusCode === 400) return res.status(400).json({ error: error.message });
                throw error;
            }

            try {
                const result = await getSummaryUseCase.execute({ ...window, compare: parsed.compare });
                res.json(result);
            } catch (error) {
                logger.error('[ANALYTICS_SUMMARY_ERROR]', { errorMessage: error.message });
                const statusCode = error.statusCode || 500;
                const message = error.isOperational ? error.message : 'Failed to build analytics summary';
                res.status(statusCode).json({ error: message });
            }
        },

        async revenue(req, res) {
            let parsed;
            let window;
            try {
                ({ parsed, window } = resolve(req));
            } catch (error) {
                if (error.statusCode === 400) return res.status(400).json({ error: error.message });
                throw error;
            }

            try {
                const result = await getRevenueUseCase.execute({
                    from: window.from,
                    to: window.to,
                    granularity: parsed.granularity,
                });
                res.json(result);
            } catch (error) {
                logger.error('[ANALYTICS_REVENUE_ERROR]', { errorMessage: error.message });
                const statusCode = error.statusCode || 500;
                const message = error.isOperational ? error.message : 'Failed to build revenue series';
                res.status(statusCode).json({ error: message });
            }
        },

        async orderStatus(req, res) {
            let window;
            try {
                ({ window } = resolve(req));
            } catch (error) {
                if (error.statusCode === 400) return res.status(400).json({ error: error.message });
                throw error;
            }

            try {
                const result = await getOrderStatusUseCase.execute({ from: window.from, to: window.to });
                res.json(result);
            } catch (error) {
                logger.error('[ANALYTICS_ORDER_STATUS_ERROR]', { errorMessage: error.message });
                const statusCode = error.statusCode || 500;
                const message = error.isOperational ? error.message : 'Failed to build order status analytics';
                res.status(statusCode).json({ error: message });
            }
        },

        async customers(req, res) {
            let parsed;
            let window;
            try {
                ({ parsed, window } = resolve(req));
            } catch (error) {
                if (error.statusCode === 400) return res.status(400).json({ error: error.message });
                throw error;
            }

            try {
                const result = await getCustomersUseCase.execute({
                    from: window.from,
                    to: window.to,
                    granularity: parsed.granularity,
                    limit: parsed.limit,
                });
                res.json(result);
            } catch (error) {
                logger.error('[ANALYTICS_CUSTOMERS_ERROR]', { errorMessage: error.message });
                const statusCode = error.statusCode || 500;
                const message = error.isOperational ? error.message : 'Failed to build customer analytics';
                res.status(statusCode).json({ error: message });
            }
        },

        async products(req, res) {
            let parsed;
            let window;
            try {
                ({ parsed, window } = resolve(req));
            } catch (error) {
                if (error.statusCode === 400) return res.status(400).json({ error: error.message });
                throw error;
            }

            try {
                const result = await getProductsUseCase.execute({
                    from: window.from,
                    to: window.to,
                    limit: parsed.limit,
                    lowStockThreshold: parsed.lowStockThreshold,
                });
                res.json(result);
            } catch (error) {
                logger.error('[ANALYTICS_PRODUCTS_ERROR]', { errorMessage: error.message });
                const statusCode = error.statusCode || 500;
                const message = error.isOperational ? error.message : 'Failed to build product analytics';
                res.status(statusCode).json({ error: message });
            }
        },

        async refunds(req, res) {
            let window;
            try {
                ({ window } = resolve(req));
            } catch (error) {
                if (error.statusCode === 400) return res.status(400).json({ error: error.message });
                throw error;
            }

            try {
                const result = await getRefundsUseCase.execute({ from: window.from, to: window.to });
                res.json(result);
            } catch (error) {
                logger.error('[ANALYTICS_REFUNDS_ERROR]', { errorMessage: error.message });
                const statusCode = error.statusCode || 500;
                const message = error.isOperational ? error.message : 'Failed to build refund analytics';
                res.status(statusCode).json({ error: message });
            }
        },
    };
}

export { createAnalyticsController };