import database from '../../infrastructure/database/postgres-database.js';
import { config } from '../../config/env.js';

// MT3-12 gate: RLS path active only when TENANT_MODE=on AND
// DATABASE_APP_URL is set; otherwise withTenant is a plain transaction
// pass-through (no set_config) and behaviour is byte-identical.
function resolveTenantRlsActive({ mode = config.tenant.mode, appUrl = config.database.appUrl } = {}) {
    return mode === 'on' && Boolean(appUrl);
}

// Transaction-scoped tenant helper (P0-03). withTenant(storeId, callback)
// runs the callback inside the existing withTransaction client and sets the
// transaction-local app.store_id GUC FIRST, via
//   SELECT set_config('app.store_id', $1, true)
// The third argument (true) makes it transaction-local: it dies at
// COMMIT/ROLLBACK. That is the only safe form on the Supabase transaction
// pooler (port 6543), where the pooler pins a server connection per
// transaction but reuses it for the next tenant afterwards — a session-level
// SET would leak the previous tenant's id. Never use a bare SET here.
//
// Cost: one extra round-trip per transaction (~1-5 ms remote). Reads stay
// explicit-WHERE (no transaction), so withTenant only wraps the paths that
// already transact (returns, order create, bulk upsert, address upsert).
function createWithTenant({ withTransaction, tenantActive = true }) {
    if (typeof withTransaction !== 'function') {
        throw new TypeError('createWithTenant requires a withTransaction function');
    }

    return async function withTenant(storeId, callback) {
        if (typeof callback !== 'function') {
            throw new TypeError('withTenant requires a callback');
        }
        if (!tenantActive) {
            // Flag off: no set_config, no store validation side-effects —
            // the callback runs in a plain transaction exactly as before.
            return withTransaction(async (client) => callback(client));
        }
        const id = Number(storeId);
        if (!Number.isInteger(id) || id <= 0) {
            throw new TypeError('withTenant requires a positive store id');
        }
        return withTransaction(async (client) => {
            await client.query("SELECT set_config('app.store_id', $1, true)", [String(id)]);
            return callback(client);
        });
    };
}

const withTenant = createWithTenant({
    withTransaction: database.withTransaction,
    tenantActive: resolveTenantRlsActive(),
});

export { createWithTenant, resolveTenantRlsActive, withTenant };
export default { createWithTenant, withTenant };
