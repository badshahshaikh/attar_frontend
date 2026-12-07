import express from 'express';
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

    router.get('/summary', authenticate, requireAdmin, asyncHandler(controller.summary));
    router.get('/revenue', authenticate, requireAdmin, asyncHandler(controller.revenue));
    router.get('/orders/status', authenticate, requireAdmin, asyncHandler(controller.orderStatus));
    router.get('/customers', authenticate, requireAdmin, asyncHandler(controller.customers));
    router.get('/products', authenticate, requireAdmin, asyncHandler(controller.products));
    router.get('/refunds', authenticate, requireAdmin, asyncHandler(controller.refunds));

    return router;
}

export { createAnalyticsRouter };