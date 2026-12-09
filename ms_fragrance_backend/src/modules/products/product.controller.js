import { parseProductIdParam, parseProductIdList, parseListQuery } from './product.validator.js';
import { FRAGRANCE_FAMILIES } from './product.constants.js';
import { logger } from '../../shared/logging/logger.js';
import AppError from '../../core/errors/AppError.js';
import { randomUUID } from 'node:crypto';

function createProductController({
    getProductsUseCase,
    getProductByIdUseCase,
    createProductUseCase,
    updateProductUseCase,
    deleteProductUseCase,
    deleteProductsUseCase,
    bulkUpsertProductsUseCase,
    uploadProductImageUseCase,
    getBrandsUseCase,
    getCategoriesUseCase,
    aiFillProductUseCase,
    aiGenerateProductImageUseCase,
    activateProductUseCase,
    deactivateProductUseCase
}) {
    return {
        async list(req, res, includeInactive = false) {
            try {
                const filters = { ...parseListQuery(req.query), includeInactive };
                const result = await getProductsUseCase.execute(filters);
                res.json(result);
            } catch (error) {
                logger.error('[PRODUCT_LIST_ERROR]', {
                    errorCode: error.code || null,
                    errorMessage: error.message,
                });
                const statusCode = error.statusCode || 500;
                const message = error.isOperational ? error.message : 'Failed to fetch products';
                res.status(statusCode).json({ error: message });
            }
        },

        async brands(req, res) {
            try {
                const brands = await getBrandsUseCase.execute();
                res.json(brands);
            } catch (error) {
                logger.error('[PRODUCT_BRANDS_ERROR]', { errorMessage: error.message });
                const statusCode = error.statusCode || 500;
                const message = error.isOperational ? error.message : 'Failed to fetch brands';
                res.status(statusCode).json({ error: message });
            }
        },

        async categories(req, res) {
            try {
                const categories = await getCategoriesUseCase.execute();
                res.json(categories);
            } catch (error) {
                logger.error('[PRODUCT_CATEGORIES_ERROR]', { errorMessage: error.message });
                const statusCode = error.statusCode || 500;
                const message = error.isOperational ? error.message : 'Failed to fetch categories';
                res.status(statusCode).json({ error: message });
            }
        },

        fragranceFamilies(req, res) {
            res.json(FRAGRANCE_FAMILIES);
        },

        async uploadImage(req, res) {
            if (!req.file) {
                return res.status(400).json({ error: 'No file uploaded' });
            }
            try {
                const uploaded = await uploadProductImageUseCase.execute(req.file, req.body.productId);
                return res.json({ imageUrl: uploaded.url, filename: uploaded.path });
            } catch (error) {
                logger.error('Supabase image upload failed', { errorMessage: error.message });
                return res.status(502).json({ error: 'Image upload failed' });
            }
        },

        async getById(req, res, includeInactive = false) {
            const id = parseProductIdParam(req.params.id);
            if (!id) {
                return res.status(400).json({ error: 'Product ID must be a positive integer' });
            }
            try {
                const product = await getProductByIdUseCase.execute(id);
                if (!includeInactive && product.status !== 'active') {
                    return res.status(404).json({ error: 'Product not found' });
                }
                res.json(product);
            } catch (error) {
                logger.error('[PRODUCT_GET_ERROR]', { productId: id, errorMessage: error.message });
                const statusCode = error.statusCode || 500;
                const message = error.isOperational ? error.message : 'Failed to fetch product';
                res.status(statusCode).json({ error: message });
            }
        },

        async create(req, res) {
            try {
                const product = await createProductUseCase.execute(req.body);
                return res.status(201).json(product);
            } catch (error) {
                logger.error('[PRODUCT_CREATE_ERROR]', { errorMessage: error.message });
                const statusCode = error.statusCode || 500;
                const message = error.isOperational ? error.message : 'Failed to create product';
                res.status(statusCode).json({ error: message });
            }
        },

        async update(req, res) {
            const id = parseProductIdParam(req.params.id);
            if (!id) {
                return res.status(400).json({ error: 'Product ID must be a positive integer' });
            }
            try {
                logger.info('[PUT_TRACE]', { stage: 'controller_received', productId: id });
                const result = await updateProductUseCase.execute(id, req.body);
                res.json(result.product);
                logger.info('[PRODUCT_UPDATE]', { stage: 'complete', productId: id, imageChanged: result.imageChanged });
            } catch (error) {
                logger.error('[PRODUCT_UPDATE_ERROR]', { productId: id, errorMessage: error.message });
                const statusCode = error.statusCode || 500;
                const message = error.isOperational ? error.message : 'Failed to update product';
                res.status(statusCode).json({ error: message });
            }
        },

        async delete(req, res) {
            const id = parseProductIdParam(req.params.id);
            if (!id) {
                return res.status(400).json({ error: 'Product ID must be a positive integer' });
            }
            try {
                const deleted = await deleteProductUseCase.execute(id);
                res.json({ message: 'Product deleted', id });
            } catch (error) {
                logger.error('[PRODUCT_DELETE_ERROR]', { productId: id, errorMessage: error.message });
                const statusCode = error.statusCode || 500;
                const message = error.isOperational ? error.message : 'Failed to delete product';
                res.status(statusCode).json({ error: message });
            }
        },

        async activate(req, res) {
            const id = parseProductIdParam(req.params.id);
            if (!id) {
                return res.status(400).json({ error: 'Product ID must be a positive integer' });
            }
            try {
                const product = await activateProductUseCase.execute(id);
                res.json(product);
            } catch (error) {
                logger.error('[PRODUCT_ACTIVATE_ERROR]', { productId: id, errorMessage: error.message });
                const statusCode = error.statusCode || 500;
                const message = error.isOperational ? error.message : 'Failed to activate product';
                res.status(statusCode).json({ error: message });
            }
        },

        async deactivate(req, res) {
            const id = parseProductIdParam(req.params.id);
            if (!id) {
                return res.status(400).json({ error: 'Product ID must be a positive integer' });
            }
            try {
                const product = await deactivateProductUseCase.execute(id);
                res.json(product);
            } catch (error) {
                logger.error('[PRODUCT_DEACTIVATE_ERROR]', { productId: id, errorMessage: error.message });
                const statusCode = error.statusCode || 500;
                const message = error.isOperational ? error.message : 'Failed to deactivate product';
                res.status(statusCode).json({ error: message });
            }
        },

        async bulkDelete(req, res) {
            let ids;
            try {
                ids = parseProductIdList(req.body?.ids);
            } catch (error) {
                logger.error('[PRODUCT_BULK_DELETE_ERROR]', { errorMessage: error.message });
                const statusCode = error.statusCode || 400;
                const message = error.isOperational ? error.message : 'Invalid product IDs';
                return res.status(statusCode).json({ error: message });
            }
            try {
                const result = await deleteProductsUseCase.execute(ids);
                return res.json({
                    message: result.notFoundIds.length > 0
                        ? 'Some products were deleted; others were not found'
                        : 'Products deleted',
                    deletedIds: result.deletedIds,
                    deletedCount: result.deletedCount,
                    notFoundIds: result.notFoundIds
                });
            } catch (error) {
                logger.error('[PRODUCT_BULK_DELETE_ERROR]', { requestedCount: ids.length, errorMessage: error.message });
                const statusCode = error.statusCode || 500;
                const message = error.isOperational ? error.message : 'Failed to delete products';
                return res.status(statusCode).json({ error: message });
            }
        },

        async bulkUpsert(req, res) {
            const { create, update } = req.body;
            if (!Array.isArray(create) && !Array.isArray(update)) {
                return res.status(400).json({ error: '"create" and/or "update" must be arrays' });
            }
            try {
                const result = await bulkUpsertProductsUseCase.execute({
                    create: Array.isArray(create) ? create : [],
                    update: Array.isArray(update) ? update : [],
                });
                if (!result.success) {
                    return res.status(422).json(result);
                }
                return res.status(200).json(result);
            } catch (error) {
                logger.error('[BULK_UPSERT_ERROR]', { errorMessage: error.message });
                if (error.code === 'DATABASE_UNAVAILABLE') {
                    return res.status(503).json({ error: error.message });
                }
                return res.status(500).json({ error: 'Failed to save products. No database changes were made.' });
            }
        },
        async aiFill(req, res) {
            const requestId = req.id || randomUUID();
            res.setHeader('X-Request-Id', requestId);

            try {
                const { name } = req.body;

                if (!name || !name.trim()) {
                    return res.status(400).json({
                        error: 'Product name is required'
                    });
                }

                const product = await aiFillProductUseCase.execute({
                    name: name.trim(),
                    requestId
                });

                return res.json({
                    product
                });
            } catch (error) {
                logger.error('[PRODUCT_AI_FILL_ERROR]', {
                    requestId,
                    errorMessage: error.message
                });

                const statusCode = error.statusCode || 500;
                const message = error.isOperational
                    ? error.message
                    : 'Failed to generate product information';

                return res.status(statusCode).json({
                    error: message
                });
            }
        },
        async generateProductImage(req, res) {
            try {
                const image = await aiGenerateProductImageUseCase.execute(
                    req.body
                );

                res.json({ image });
            } catch (error) {
                logger.error('[AI_PRODUCT_IMAGE_ERROR]', {
                    errorMessage: error.message
                });

                // Surface safe, operational messages (e.g. missing master image
                // → 503, missing name → 400). Unknown errors stay generic so we
                // never leak internals or secrets to the client.
                const statusCode = error.statusCode || 500;
                const message = error.isOperational
                    ? error.message
                    : 'Failed to generate product images';

                res.status(statusCode).json({ error: message });
            }
        },
    };
}

export {
    createProductController
};
