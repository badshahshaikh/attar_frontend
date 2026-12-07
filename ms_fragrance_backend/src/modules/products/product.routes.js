import express from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { requireRole } from '../../shared/middleware/require-role.js';
import { asyncHandler } from '../../shared/middleware/async-handler.js';
import { upload } from './product.upload.js';

function createProductRouter(controller) {
  const router = express.Router();
  const requireAdmin = requireRole('admin');
  const productAdminLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    message: { error: 'Too many product management requests. Please try again later.' },
    validate: { forwardedHeader: false },
  });
  router.get('/', asyncHandler((req, res) => controller.list(req, res, false)));
  router.get('/admin', productAdminLimiter, authenticate, requireAdmin, asyncHandler((req, res) => controller.list(req, res, true)));
  router.get('/admin/:id', productAdminLimiter, authenticate, requireAdmin, asyncHandler((req, res) => controller.getById(req, res, true)));
  router.get('/brands', controller.brands);
  router.get('/fragrance-families', controller.fragranceFamilies);
  router.post(
    '/ai-fill',
    authenticate,
    requireAdmin,
    asyncHandler(controller.aiFill)
  );
  router.post(
    '/ai-image',
    authenticate,
    requireAdmin,
    asyncHandler(controller.generateProductImage)
  );
  router.post('/upload-image', authenticate, requireAdmin, upload.single('image'), asyncHandler(controller.uploadImage));
  router.post('/bulk-upsert', authenticate, requireAdmin, asyncHandler(controller.bulkUpsert));
  router.delete('/bulk', authenticate, requireAdmin, asyncHandler(controller.bulkDelete));
  router.patch('/:id/activate', authenticate, requireAdmin, asyncHandler(controller.activate));
  router.patch('/:id/deactivate', authenticate, requireAdmin, asyncHandler(controller.deactivate));
  router.get('/:id', asyncHandler((req, res) => controller.getById(req, res, false)));
  router.post('/', authenticate, requireAdmin, asyncHandler(controller.create));
  router.put('/:id', authenticate, requireAdmin, asyncHandler(controller.update));
  router.delete('/:id', authenticate, requireAdmin, asyncHandler(controller.delete));
  return router;
}

export {
  createProductRouter
};
