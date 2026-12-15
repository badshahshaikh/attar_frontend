import { performance } from 'node:perf_hooks';
import {
    PRODUCT_COLUMNS,
    PRODUCT_WRITE_COLUMNS,
} from './product.constants.js';
import { logger } from '../../shared/logging/logger.js';
// const { where, values } = buildProductWhere(filters);
import { buildProductWhere } from './product.query-builder.js';
import { config } from '../../config/env.js';
import { getCurrentStoreId } from '../../shared/database/tenant-context.js';

// Tenant scope (P0-05): current store from the ALS context set by
// resolve-tenant (P0-03); outside a request falls back to store 1. Writes
// stamp store_id as an extra trailing column — PRODUCT_WRITE_COLUMNS and
// the mapper payload shape are deliberately unchanged.
const currentStoreId = () => getCurrentStoreId() ?? config.tenant.fallbackStoreId;
const WRITE_COLUMNS_WITH_STORE = [...PRODUCT_WRITE_COLUMNS, 'store_id'];

function createProductRepository({ query }) {
    // Helper: run a query using an explicit pg client (for transactions) or the default pool.
    async function run(sql, values, client) {
        if (client) return client.query(sql, values);
        return query(sql, values);
    }
    return {

        async findAll(filters) {
            const requestId = 'listing';
            const start = performance.now();

            console.log('FILTERS:', filters);

            const { where, values } = buildProductWhere(filters, currentStoreId());

            console.log('GENERATED WHERE:', where);
            // console.log('QUERY VALUES:', values);

            const countStart = performance.now();
            // Count matching products
            const countResult = await query(
                `
            SELECT COUNT(*)::int AS total
            FROM products
            ${where}
        `,
                values
            );
            const countElapsed = Math.round(performance.now() - countStart);

            const limitIndex = values.length + 1;
            const offsetIndex = values.length + 2;

            const productsStart = performance.now();
            const productsResult = await query(
                `
            SELECT ${PRODUCT_COLUMNS}
            FROM products
            ${where}
            ORDER BY id ASC
            LIMIT $${limitIndex}
            OFFSET $${offsetIndex}
        `,
                [
                    ...values,
                    filters.limit,
                    (filters.page - 1) * filters.limit
                ]
            );
            const productsElapsed = Math.round(performance.now() - productsStart);

            const totalElapsed = Math.round(performance.now() - start);

            console.log(
                '[PRODUCT_LIST_TIMING]',
                {
                    requestId,
                    countMs: countElapsed,
                    productsMs: productsElapsed,
                    totalMs: totalElapsed,
                }
            );

            return {
                rows: productsResult.rows,
                total: countResult.rows[0].total
            };
        },
        async findById(id) {
            const result = await query(`SELECT ${PRODUCT_COLUMNS} FROM products WHERE id = $1 AND store_id = $2`, [id, currentStoreId()]);
            return result.rows[0] || null;
        },
        async findImageById(id) {
            const result = await query('SELECT image_url, image_urls, slug FROM products WHERE id = $1 AND store_id = $2', [id, currentStoreId()]);
            return result.rows[0] || null;
        },
        async create(values) {
            const placeholders = WRITE_COLUMNS_WITH_STORE.map((_, index) => `$${index + 1}`).join(', ');
            const result = await query(`INSERT INTO products (${WRITE_COLUMNS_WITH_STORE.join(', ')}) VALUES (${placeholders}) RETURNING ${PRODUCT_COLUMNS}`, [...values, currentStoreId()]);
            return result.rows[0];
        },
        async update(id, updates) {
            const columns = Object.keys(updates);
            const values = Object.values(updates);
            const assignments = columns.map((column, index) => `${column} = $${index + 1}`).join(', ');
            const sql = `UPDATE products SET ${assignments}, updated_at = NOW() WHERE id = $${columns.length + 1} AND store_id = $${columns.length + 2} RETURNING ${PRODUCT_COLUMNS}`;
            const parameters = [...values, id, currentStoreId()];
            logger.info('[PUT_TRACE]', { stage: 'repository_update_start', productId: id, sql, parameters });
            try {
                const result = await query(sql, parameters);
                logger.info('[PUT_TRACE]', { stage: 'repository_update_complete', productId: id, rowReturned: Boolean(result.rows[0]) });
                return result.rows[0] || null;
            } catch (error) {
                logger.error('[PUT_TRACE]', { stage: 'repository_update_error', productId: id, errorCode: error.code || null, errorDetail: error.detail || null, errorMessage: error.message, errorStack: error.stack || null });
                throw error;
            }
        },
        async delete(id) {
            const result = await query('DELETE FROM products WHERE id = $1 AND store_id = $2 RETURNING id', [id, currentStoreId()]);
            return result.rows[0] || null;
        },
        async updateStockStatus(id, inStock) {
            const result = await query(
                `UPDATE products SET in_stock = $1, updated_at = NOW() WHERE id = $2 AND store_id = $3 RETURNING ${PRODUCT_COLUMNS}`,
                [inStock, id, currentStoreId()]
            );
            return result.rows[0] || null;
        },
        async findImagesByIds(ids, client) {
            const result = await run('SELECT id, image_url, image_urls FROM products WHERE id = ANY($1::int[]) AND store_id = $2', [ids, currentStoreId()], client);
            return result.rows;
        },
        async deleteProductsByIds(ids, client) {
            const result = await run('DELETE FROM products WHERE id = ANY($1::int[]) AND store_id = $2 RETURNING id', [ids, currentStoreId()], client);
            return result.rows.map((row) => row.id);
        },
        async bulkCreate(products, client) {
            const placeholders = WRITE_COLUMNS_WITH_STORE.map((_, i) => `$${i + 1}`).join(', ');
            const insertSql = `INSERT INTO products (${WRITE_COLUMNS_WITH_STORE.join(', ')}) VALUES (${placeholders}) RETURNING ${PRODUCT_COLUMNS}`;
            const rows = [];
            for (const values of products) {
                const result = await run(insertSql, [...values, currentStoreId()], client);
                if (result.rows[0]) rows.push(result.rows[0]);
            }
            return rows;
        },
        async bulkUpdate(products, client) {
            const assignments = PRODUCT_WRITE_COLUMNS.map((col, i) => `${col} = $${i + 1}`).join(', ');
            const updateSql = `UPDATE products SET ${assignments}, updated_at = NOW() WHERE id = $${PRODUCT_WRITE_COLUMNS.length + 1} AND store_id = $${PRODUCT_WRITE_COLUMNS.length + 2} RETURNING ${PRODUCT_COLUMNS}`;
            const rows = [];
            for (const { id, values } of products) {
                const result = await run(updateSql, [...values, id, currentStoreId()], client);
                if (result.rows[0]) rows.push(result.rows[0]);
            }
            return rows;
        },
    };
}

export { createProductRepository };