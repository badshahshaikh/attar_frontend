import { logger } from '../../shared/logging/logger.js';
import { config } from '../../config/env.js';
import { getCurrentStoreId } from '../../shared/database/tenant-context.js';

// Tenant scope (P0-04): the current store comes from the ALS context set by
// resolve-tenant (P0-03); outside a request it falls back to store 1, which
// is correct while MS Fragrance is the only store.
const currentStoreId = () => getCurrentStoreId() ?? config.tenant.fallbackStoreId;

function createSettingsRepository({ query }) {
    return {
        async getByKey(key) {
            try {
                const result = await query(
                    'SELECT setting_value FROM website_settings WHERE setting_key = $1 AND store_id = $2',
                    [key, currentStoreId()]
                );
                if (result.rows.length === 0) {
                    return null;
                }
                return result.rows[0].setting_value;
            } catch (error) {
                logger.error('[SETTINGS_GET_ERROR]', { key, errorMessage: error.message });
                throw error;
            }
        },

        async upsert(key, value) {
            try {
                // Conflict target is migration 012's composite unique
                // (store_id, setting_key) — deploy only after 012 is applied
                // (see docs/MIGRATION_RUNBOOK_P0.md); the old global unique
                // is dropped separately by 012b.
                const result = await query(
                    `INSERT INTO website_settings (setting_key, setting_value, store_id, updated_at)
                     VALUES ($1, $2, $3, NOW())
                     ON CONFLICT (store_id, setting_key)
                     DO UPDATE SET setting_value = $2, updated_at = NOW()
                     RETURNING setting_value`,
                    [key, value, currentStoreId()]
                );
                return result.rows[0].setting_value;
            } catch (error) {
                logger.error('[SETTINGS_UPSERT_ERROR]', { key, errorMessage: error.message });
                throw error;
            }
        }
    };
}

export { createSettingsRepository };