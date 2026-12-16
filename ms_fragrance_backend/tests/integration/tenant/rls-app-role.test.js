import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { testDbConfig } from './test-db.js';

// MT3-12 gated RLS test. Requires migrations 010-014 applied to the LOCAL
// TEST DB only (sslmode=disable). Owner runs:
//   MT3_TEST_DATABASE_URL=postgres://...@localhost:5432/<testdb>?sslmode=disable
//   MT3_APP_DATABASE_URL=postgres://msf_app:...@localhost:5432/<testdb>?sslmode=disable
const gated = Boolean(process.env.MT3_TEST_DATABASE_URL && process.env.MT3_APP_DATABASE_URL);
const MARKER = `rls-probe-${Date.now()}`;

test('msf_app: store context sees own rows only; unset sees 0; wrong-store insert fails', { skip: !gated }, async () => {
    const owner = new pg.Pool(testDbConfig());
    const app = new pg.Pool(testDbConfig(process.env.MT3_APP_DATABASE_URL));
    const seeded = [];
    try {
        const who = await app.query('SELECT current_user AS u');
        assert.equal(who.rows[0].u, 'msf_app');
        const role = await app.query("SELECT rolbypassrls, rolsuper FROM pg_roles WHERE rolname = 'msf_app'");
        assert.equal(role.rows[0].rolbypassrls, false);
        assert.equal(role.rows[0].rolsuper, false);

        for (const storeId of [1, 9]) {
            const r = await owner.query('INSERT INTO public.brands (name, store_id) VALUES ($1,$2) RETURNING id', [`${MARKER}-${storeId}`, storeId]);
            seeded.push(r.rows[0].id);
        }

        const c1 = await app.connect();
        try {
            await c1.query('BEGIN');
            await c1.query("SELECT set_config('app.store_id', '1', true)");
            const seen = await c1.query('SELECT store_id FROM public.brands WHERE name LIKE $1', [`${MARKER}%`]);
            assert.deepEqual(seen.rows.map((r) => Number(r.store_id)), [1]);
            // Resolved via SECURITY DEFINER without tenant context on this conn:
            const definer = await c1.query('SELECT public.resolve_store_for_razorpay_order($1) AS sid', ['nope']);
            assert.equal(definer.rows[0].sid, null);
            await assert.rejects(
                c1.query('INSERT INTO public.brands (name, store_id) VALUES ($1, 9)', [MARKER]),
                (e) => e.code === '42501'
            );
            await c1.query('ROLLBACK');
        } finally { c1.release(); }

        const c2 = await app.connect();
        try {
            await c2.query('BEGIN');
            const none = await c2.query('SELECT id FROM public.brands WHERE name LIKE $1', [`${MARKER}%`]);
            assert.equal(none.rows.length, 0, 'no app.store_id context must see zero rows (fail closed)');
            await c2.query('ROLLBACK');
        } finally { c2.release(); }
    } finally {
        if (seeded.length) await owner.query('DELETE FROM public.brands WHERE id = ANY($1::bigint[])', [seeded]).catch(() => {});
        await app.end(); await owner.end();
    }
});
