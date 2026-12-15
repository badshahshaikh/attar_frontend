import database from '../../infrastructure/database/postgres-database.js';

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
function createWithTenant({ withTransaction }) {
    if (typeof withTransaction !== 'function') {
        throw new TypeError('createWithTenant requires a withTransaction function');
    }

    return async function withTenant(storeId, callback) {
        const id = Number(storeId);
        if (!Number.isInteger(id) || id <= 0) {
            throw new TypeError('withTenant requires a positive store id');
        }
        if (typeof callback !== 'function') {
            throw new TypeError('withTenant requires a callback');
        }
        return withTransaction(async (client) => {
            await client.query("SELECT set_config('app.store_id', $1, true)", [String(id)]);
            return callback(client);
        });
    };
}

const withTenant = createWithTenant({ withTransaction: database.withTransaction });

export { createWithTenant, withTenant };
export default { createWithTenant, withTenant };
