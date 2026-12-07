import express from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { requireRole } from '../../shared/middleware/require-role.js';
import { asyncHandler } from '../../shared/middleware/async-handler.js';
import { upload } from './product.upload.js';

function createProductRouter(controller) {
  const router = express.Router();
  const requireAdmin = requireRole('admin');
  const adminLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    message: { error: 'Too many product management requests. Please try again later.' },
    validate: { forwardedHeader: false },
  });
  const adminMiddleware = [authenticate, requireAdmin];
  router.get('/', asyncHandler((req, res) => controller.list(req, res, false)));
  router.get('/admin', ...adminMiddleware, adminLimiter, asyncHandler((req, res) => controller.list(req, res, true)));
  router.get('/admin/:id', ...adminMiddleware, adminLimiter, asyncHandler((req, res) => controller.getById(req, res, true)));
  router.get('/brands', controller.brands);
  router.get('/fragrance-families', controller.fragranceFamilies);
  router.post(
    '/ai-fill',
    ...adminMiddleware,
    asyncHandler(controller.aiFill)
  );
  router.post(
    '/ai-image',
    ...adminMiddleware,
    asyncHandler(controller.generateProductImage)
  );
  router.post('/upload-image', ...adminMiddleware, upload.single('image'), asyncHandler(controller.uploadImage));
  router.post('/bulk-upsert', ...adminMiddleware, asyncHandler(controller.bulkUpsert));
  router.delete('/bulk', ...adminMiddleware, asyncHandler(controller.bulkDelete));
  router.patch('/:id/activate', ...adminMiddleware, asyncHandler(controller.activate));
  router.patch('/:id/deactivate', ...adminMiddleware, asyncHandler(controller.deactivate));
  router.get('/:id', asyncHandler((req, res) => controller.getById(req, res, false)));
  router.post('/', ...adminMiddleware, asyncHandler(controller.create));
  router.put('/:id', ...adminMiddleware, asyncHandler(controller.update));
  router.delete('/:id', ...adminMiddleware, asyncHandler(controller.delete));
  return router;
}

export {
  createProductRouter
};
