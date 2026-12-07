import express from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { requireRole } from '../../shared/middleware/require-role.js';
import { asyncHandler } from '../../shared/middleware/async-handler.js';

function createUsersRouter(controller) {
    const router = express.Router();
    const requireAdmin = requireRole('admin');
    const customerAdminLimiter = rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 300,
        message: { error: 'Too many customer management requests. Please try again later.' },
        validate: { forwardedHeader: false },
    });

    // Admin-only: list registered customers
    router.get('/', customerAdminLimiter, authenticate, requireAdmin, asyncHandler(controller.list));

    // Admin-only: create a new customer
    router.post('/', customerAdminLimiter, authenticate, requireAdmin, asyncHandler(controller.create));

    router.get('/:id/orders', customerAdminLimiter, authenticate, requireAdmin, asyncHandler(controller.orders));
    router.get('/:id', customerAdminLimiter, authenticate, requireAdmin, asyncHandler(controller.get));
    router.put('/:id', customerAdminLimiter, authenticate, requireAdmin, asyncHandler(controller.update));

    return router;
}

export { createUsersRouter };
