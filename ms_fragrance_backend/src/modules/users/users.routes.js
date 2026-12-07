import express from 'express';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { requireRole } from '../../shared/middleware/require-role.js';
import { asyncHandler } from '../../shared/middleware/async-handler.js';

function createUsersRouter(controller) {
    const router = express.Router();
    const requireAdmin = requireRole('admin');

    // Admin-only: list registered customers
    router.get('/', authenticate, requireAdmin, asyncHandler(controller.list));

    // Admin-only: create a new customer
    router.post('/', authenticate, requireAdmin, asyncHandler(controller.create));

    router.get('/:id/orders', authenticate, requireAdmin, asyncHandler(controller.orders));
    router.get('/:id', authenticate, requireAdmin, asyncHandler(controller.get));
    router.put('/:id', authenticate, requireAdmin, asyncHandler(controller.update));

    return router;
}

export { createUsersRouter };
