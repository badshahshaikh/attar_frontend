import { logger } from '../../shared/logging/logger.js';
import { config } from '../../config/env.js';
import { getCurrentStoreId } from '../../shared/database/tenant-context.js';

// Tenant scope (P0-05): current store from the ALS context set by
// resolve-tenant (P0-03); outside a request falls back to store 1.
// NOTE: brands/categories name uniques are still global until migration
// 012 (P0-11), so the same name in two stores collides until then — the
// store_id predicates here already prevent cross-store reads/writes.
const currentStoreId = () => getCurrentStoreId() ?? config.tenant.fallbackStoreId;

function createCatalogRepository({ query }) {
    return {
        // Brand operations
        async getAllBrands() {
            try {
                const result = await query('SELECT id, name, created_at, updated_at FROM brands WHERE store_id = $1 ORDER BY name ASC', [currentStoreId()]);
                return result.rows;
            } catch (error) {
                logger.error('[GET_ALL_BRANDS_ERROR]', { errorMessage: error.message });
                throw error;
            }
        },

        async getBrandById(id) {
            try {
                const result = await query('SELECT id, name, created_at, updated_at FROM brands WHERE id = $1 AND store_id = $2', [id, currentStoreId()]);
                return result.rows[0] || null;
            } catch (error) {
                logger.error('[GET_BRAND_BY_ID_ERROR]', { brandId: id, errorMessage: error.message });
                throw error;
            }
        },

        async createBrand(name) {
            try {
                const result = await query(
                    'INSERT INTO brands (name, store_id) VALUES ($1, $2) RETURNING id, name, created_at, updated_at',
                    [name.trim(), currentStoreId()]
                );
                return result.rows[0];
            } catch (error) {
                logger.error('[CREATE_BRAND_ERROR]', { errorMessage: error.message });
                throw error;
            }
        },

        async updateBrand(id, name) {
            try {
                const result = await query(
                    'UPDATE brands SET name = $1, updated_at = NOW() WHERE id = $2 AND store_id = $3 RETURNING id, name, created_at, updated_at',
                    [name.trim(), id, currentStoreId()]
                );
                return result.rows[0] || null;
            } catch (error) {
                logger.error('[UPDATE_BRAND_ERROR]', { brandId: id, errorMessage: error.message });
                throw error;
            }
        },

        async deleteBrand(id) {
            try {
                const result = await query('DELETE FROM brands WHERE id = $1 AND store_id = $2 RETURNING id', [id, currentStoreId()]);
                return result.rows[0] || null;
            } catch (error) {
                logger.error('[DELETE_BRAND_ERROR]', { brandId: id, errorMessage: error.message });
                throw error;
            }
        },

        // Category operations
        async getAllCategories() {
            try {
                const result = await query('SELECT id, name, created_at, updated_at FROM categories WHERE store_id = $1 ORDER BY name ASC', [currentStoreId()]);
                return result.rows;
            } catch (error) {
                logger.error('[GET_ALL_CATEGORIES_ERROR]', { errorMessage: error.message });
                throw error;
            }
        },

        async getCategoryById(id) {
            try {
                const result = await query('SELECT id, name, created_at, updated_at FROM categories WHERE id = $1 AND store_id = $2', [id, currentStoreId()]);
                return result.rows[0] || null;
            } catch (error) {
                logger.error('[GET_CATEGORY_BY_ID_ERROR]', { categoryId: id, errorMessage: error.message });
                throw error;
            }
        },

        async createCategory(name) {
            try {
                const result = await query(
                    'INSERT INTO categories (name, store_id) VALUES ($1, $2) RETURNING id, name, created_at, updated_at',
                    [name.trim(), currentStoreId()]
                );
                return result.rows[0];
            } catch (error) {
                logger.error('[CREATE_CATEGORY_ERROR]', { errorMessage: error.message });
                throw error;
            }
        },

        async updateCategory(id, name) {
            try {
                const result = await query(
                    'UPDATE categories SET name = $1, updated_at = NOW() WHERE id = $2 AND store_id = $3 RETURNING id, name, created_at, updated_at',
                    [name.trim(), id, currentStoreId()]
                );
                return result.rows[0] || null;
            } catch (error) {
                logger.error('[UPDATE_CATEGORY_ERROR]', { categoryId: id, errorMessage: error.message });
                throw error;
            }
        },

        async deleteCategory(id) {
            try {
                const result = await query('DELETE FROM categories WHERE id = $1 AND store_id = $2 RETURNING id', [id, currentStoreId()]);
                return result.rows[0] || null;
            } catch (error) {
                logger.error('[DELETE_CATEGORY_ERROR]', { categoryId: id, errorMessage: error.message });
                throw error;
            }
        }
    };
}

export { createCatalogRepository };
