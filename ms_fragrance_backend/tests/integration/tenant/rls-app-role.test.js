import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { testDbConfig } from './test-db.js';

// MT3-12 gated RLS test. Requires migrations 010-014 applied to the LOCAL
// TEST DB only (sslmode=disable). Owner runs:
//   MT3_TEST_DATABASE_URL=postgres://...@localhost:5432/<testdb>?sslmode=disable
//   MT3_APP_DATABASE_URL=postgres://msf_app:...@localhost:5432/<testdb>?sslmode=disable
//
// One owner transaction seeds a fake store 9 (slug zz-leak-9) plus one brand
// and one product per store, then SET LOCAL ROLE msf_app exercises the 013
// policies. Everything rolls back — nothing persists. A separate real
// msf_app connection (MT3_APP_DATABASE_URL) proves login/EXECUTE still work.
const gated = Boolean(process.env.MT3_TEST_DATABASE_URL && process.env.MT3_APP_DATABASE_URL);
const MARKER = `rls-probe-${Date.now()}`;

test('msf_app RLS: own-store rows only, unset sees 0, wrong-store insert 42501', { skip: !gated }, async () => {
    const owner = new pg.Pool(testDbConfig());
    const app = new pg.Pool(testDbConfig(process.env.MT3_APP_DATABASE_URL));
    try {
        // --- Real msf_app connection: login, role flags, stores readable ---
        const who = await app.query('SELECT current_user AS u');
        assert.equal(who.rows[0].u, 'msf_app');
        const role = await app.query("SELECT rolbypassrls, rolsuper FROM pg_roles WHERE rolname = 'msf_app'");
        assert.equal(role.rows[0].rolbypassrls, false);
        assert.equal(role.rows[0].rolsuper, false);
        const stores = await app.query('SELECT id FROM public.stores LIMIT 1');
        assert.equal(stores.rows.length, 1, 'msf_app must be able to read stores (tenant resolution)');
        const definer = await app.query('SELECT public.resolve_store_for_razorpay_order($1) AS sid', ['nope']);
        assert.equal(definer.rows[0].sid, null);
        const unsetReal = await app.query('SELECT id FROM public.brands WHERE name LIKE $1', [`${MARKER}%`]);
        assert.equal(unsetReal.rows.length, 0, 'real msf_app with no context must see zero tenant rows');

        // --- Owner tx: seed store 1 + fake store 9 rows, then act as msf_app ---
        const client = await owner.connect();
        try {
            await client.query('BEGIN');
            const store1Res = await client.query("SELECT id FROM public.stores WHERE slug = 'ms-fragrance'");
            assert.equal(store1Res.rows.length, 1, 'store 1 (ms-fragrance) must exist in the test DB');
            const store1 = store1Res.rows[0].id;
            const store9Res = await client.query(
                "INSERT INTO public.stores (slug, name) VALUES ('zz-leak-9', 'Leak 9') RETURNING id"
            );
            const store9 = store9Res.rows[0].id;

            for (const storeId of [store1, store9]) {
                await client.query(
                    'INSERT INTO public.brands (name, store_id) VALUES ($1, $2)',
                    [`${MARKER}-${storeId}`, storeId]
                );
                await client.query(
                    'INSERT INTO public.products (name, slug, sku, price, store_id) VALUES ($1, $2, $3, $4, $5)',
                    [`${MARKER}-${storeId}`, `${MARKER.toLowerCase()}-${storeId}`, MARKER.toUpperCase(), 1, storeId]
                );
            }

            await client.query('SET LOCAL ROLE msf_app');

            // Store-1 context: sees store-1 rows only (brand + product), none of store 9's.
            await client.query("SELECT set_config('app.store_id', $1, true)", [String(store1)]);
            const brands1 = await client.query('SELECT store_id FROM public.brands WHERE name LIKE $1', [`${MARKER}%`]);
            assert.deepEqual(brands1.rows.map((r) => String(r.store_id)), [String(store1)]);
            const products1 = await client.query('SELECT store_id FROM public.products WHERE name LIKE $1', [`${MARKER}%`]);
            assert.deepEqual(products1.rows.map((r) => String(r.store_id)), [String(store1)]);

            // Store-9 context: sees only store 9's rows.
            await client.query("SELECT set_config('app.store_id', $1, true)", [String(store9)]);
            const brands9 = await client.query('SELECT store_id FROM public.brands WHERE name LIKE $1', [`${MARKER}%`]);
            assert.deepEqual(brands9.rows.map((r) => String(r.store_id)), [String(store9)]);
            const products9 = await client.query('SELECT store_id FROM public.products WHERE name LIKE $1', [`${MARKER}%`]);
            assert.deepEqual(products9.rows.map((r) => String(r.store_id)), [String(store9)]);

            // Unset context: fail closed, zero rows.
            await client.query("SELECT set_config('app.store_id', '', true)");
            const brandsNone = await client.query('SELECT id FROM public.brands WHERE name LIKE $1', [`${MARKER}%`]);
            assert.equal(brandsNone.rows.length, 0);
            const productsNone = await client.query('SELECT id FROM public.products WHERE name LIKE $1', [`${MARKER}%`]);
            assert.equal(productsNone.rows.length, 0);

            // Wrong-store INSERT under store-1 context: RLS WITH CHECK (42501), not FK (23503).
            await client.query("SELECT set_config('app.store_id', $1, true)", [String(store1)]);
            await assert.rejects(
                client.query('INSERT INTO public.brands (name, store_id) VALUES ($1, $2)', [MARKER, store9]),
                (e) => e.code === '42501'
            );
        } finally {
            await client.query('ROLLBACK').catch(() => {});
            client.release();
        }
    } finally {
        await app.end();
        await owner.end();
    }
});
