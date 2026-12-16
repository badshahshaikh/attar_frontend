import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// MT3-12 (P0-12/P0-12a): fail-closed RLS behind TENANT_MODE + DATABASE_APP_URL.
// Flag off must be byte-identical (no set_config, pool query untouched);
// flag on wraps queries in a tx with set_config('app.store_id', id, true).
const { createWithTenant, resolveTenantRlsActive } = await import('../../../src/shared/database/tenant-query.js');
const { createPostgresDatabase } = await import('../../../src/infrastructure/database/postgres-database.js');
const { runWithStore } = await import('../../../src/shared/database/tenant-context.js');
const { createCustomerOrderRepository } = await import('../../../src/modules/customer/customer-order.repository.js');

function fakeTx(calls) {
    return async (callback) => {
        calls.push(['BEGIN']);
        const client = { async query(text, values) { calls.push(['QUERY', text, values]); return { rows: [] }; } };
        try { const r = await callback(client); calls.push(['COMMIT']); return r; }
        catch (e) { calls.push(['ROLLBACK']); throw e; }
    };
}

test('rlsActive only when TENANT_MODE=on AND DATABASE_APP_URL set', () => {
    assert.equal(resolveTenantRlsActive({ mode: 'on', appUrl: 'postgresql://x' }), true);
    assert.equal(resolveTenantRlsActive({ mode: 'on' }), false);
    assert.equal(resolveTenantRlsActive({ mode: 'off', appUrl: 'postgresql://x' }), false);
    assert.equal(resolveTenantRlsActive({}), false);
});

test('withTenant flag-off: transaction wrapped, NO set_config (byte-identical)', async () => {
    const calls = [];
    const withTenant = createWithTenant({ withTransaction: fakeTx(calls), tenantActive: false });
    const r = await withTenant(1, async () => 'ok');
    assert.equal(r, 'ok');
    assert.deepEqual(calls, [['BEGIN'], ['COMMIT']]);
});

test('withTenant flag-on: set_config first inside tx', async () => {
    const calls = [];
    const withTenant = createWithTenant({ withTransaction: fakeTx(calls), tenantActive: true });
    await withTenant(9, async () => 'ok');
    assert.match(calls[1][1], /set_config\('app\.store_id',\s*\$1,\s*true\)/);
    assert.deepEqual(calls[1][2], ['9']);
});

function fakePool() {
    const poolCalls = []; const clientCalls = [];
    return {
        poolCalls, clientCalls,
        async query(text, values) { poolCalls.push([text, values]); return { rows: [{ ok: 1 }] }; },
        async connect() {
            return { async query(text, values) { clientCalls.push([text, values]); return { rows: [{ ok: 1 }] }; }, release() {} };
        },
        async end() {},
    };
}

test('postgres query(): tenantActive wraps in tx with ALS store; inactive uses pool directly', async () => {
    const offPool = fakePool();
    const off = createPostgresDatabase(offPool, { retryDelayMs: 0 });
    await off.query('SELECT * FROM products');
    assert.equal(offPool.clientCalls.length, 0);
    assert.ok(offPool.poolCalls.some(([t]) => t.includes('FROM products')));

    const onPool = fakePool();
    const on = createPostgresDatabase(onPool, { retryDelayMs: 0, tenantActive: true });
    const res = await runWithStore({ id: 7 }, () => on.query('SELECT * FROM products WHERE store_id = 7'));
    assert.equal(res.rows[0].ok, 1);
    assert.match(onPool.clientCalls[0][0], /^BEGIN/);
    assert.match(onPool.clientCalls[1][0], /set_config\('app\.store_id'/);
    assert.deepEqual(onPool.clientCalls[1][1], ['7']);
    assert.match(onPool.clientCalls[2][0], /FROM products/);
    assert.match(onPool.clientCalls.at(-1)[0], /^COMMIT/);
    assert.equal(onPool.poolCalls.filter(([t]) => t.includes('FROM products')).length, 0);
});

test('postgres withTransaction(): tenantActive sets GUC from ALS before callback', async () => {
    const pool = fakePool();
    const db = createPostgresDatabase(pool, { retryDelayMs: 0, tenantActive: true });
    await runWithStore({ id: 3 }, () => db.withTransaction(async (client) => { await client.query('SELECT 1'); }));
    assert.match(pool.clientCalls[1][0], /set_config\('app\.store_id'/);
    assert.deepEqual(pool.clientCalls[1][1], ['3']);
});

test('webhook path (rlsActive): resolves store via definer fn, reads order inside that tenant tx', async () => {
    const calls = []; const resolved = [];
    const client = { async query(text, values) { calls.push([text, values]); return { rows: [{ id: 5, store_id: 3, total: '10.00' }] }; } };
    const repo = createCustomerOrderRepository({
        query: async () => { throw new Error('pool query must not fetch order under RLS'); },
        withTransaction: async (cb) => cb(client),
        tenantRlsActive: true,
        resolveStoreForRazorpayOrder: async (id) => { resolved.push(id); return 3; },
    });
    const order = await repo.findByRazorpayOrderId('order_x');
    assert.deepEqual(resolved, ['order_x']);
    assert.equal(order.store_id, 3);
    assert.ok(calls.some(([t]) => t.includes('FROM public.orders')));
});

// --- Static checks on migrations 013/014 ---
const root = new URL('../../../', import.meta.url);
const read = (p) => readFileSync(fileURLToPath(new URL(p, root)), 'utf8');
const TENANT_TABLES = ['products', 'users', 'website_settings', 'brands', 'categories', 'addresses', 'orders', 'order_items', 'customer_cart_items', 'customer_wishlist', 'returns', 'return_items', 'return_status_history', 'return_refunds', 'seo_settings'];

test('013 enables fail-closed RLS on all 15 tenant tables, no FORCE, definer resolver', () => {
    const sql = read('migrations/013_rls_policies.sql');
    for (const t of TENANT_TABLES) {
        assert.match(sql, new RegExp(`ALTER TABLE public\\.${t} ENABLE ROW LEVEL SECURITY`), t);
        assert.match(sql, new RegExp(`CREATE POLICY .* ON public\\.${t} .*USING \\(store_id = NULLIF\\(current_setting\\('app\\.store_id', true\\), ''\\)::int\\)`), `${t} USING`);
        assert.match(sql, new RegExp(`WITH CHECK \\(store_id = NULLIF\\(current_setting\\('app\\.store_id', true\\), ''\\)::int\\)`), `${t} WITH CHECK`);
    }
    assert.doesNotMatch(sql, /^ALTER TABLE[^;]*FORCE ROW LEVEL SECURITY/m);
    assert.doesNotMatch(sql, /ALTER TABLE public\.(stores|store_domains) ENABLE/);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.resolve_store_for_razorpay_order\(p_razorpay_order_id text\)/);
    assert.match(sql, /SECURITY DEFINER/);
    assert.match(sql, /SET search_path = public/);
});

test('014 creates idempotent NOBYPASSRLS msf_app with least-privilege grants', () => {
    const sql = read('migrations/014_app_role.sql');
    assert.match(sql, /CREATE ROLE msf_app LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD 'CHANGE_ME_IN_SUPABASE_UI'/);
    assert.match(sql, /IF NOT EXISTS.*pg_roles|pg_roles.*rolname = 'msf_app'/s);
    assert.match(sql, /GRANT USAGE ON SCHEMA public TO msf_app/);
    assert.match(sql, /GRANT SELECT, INSERT, UPDATE, DELETE ON/);
    assert.match(sql, /GRANT USAGE.*ON ALL SEQUENCES IN SCHEMA public TO msf_app/s);
    assert.match(sql, /-- Rollback:/);
});
