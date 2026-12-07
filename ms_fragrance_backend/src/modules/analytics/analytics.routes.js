import express from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { requireRole } from '../../shared/middleware/require-role.js';
import { asyncHandler } from '../../shared/middleware/async-handler.js';

/**
 * Analytics routes — every endpoint is admin-only and read-only.
 * Mirrors the orders/returns router conventions.
 */
function createAnalyticsRouter(controller) {
    const router = express.Router();
    const requireAdmin = requireRole('admin');
    const adminLimiter = rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 300,
        message: { error: 'Too many analytics requests. Please try again later.' },
        validate: { forwardedHeader: false },
    });
    const adminMiddleware = [authenticate, requireAdmin, adminLimiter];

    router.get('/summary', ...adminMiddleware, asyncHandler(controller.summary));
    router.get('/revenue', ...adminMiddleware, asyncHandler(controller.revenue));
    router.get('/orders/status', ...adminMiddleware, asyncHandler(controller.orderStatus));
    router.get('/customers', ...adminMiddleware, asyncHandler(controller.customers));
    router.get('/products', ...adminMiddleware, asyncHandler(controller.products));
    router.get('/refunds', ...adminMiddleware, asyncHandler(controller.refunds));

    return router;
}

export { createAnalyticsRouter };