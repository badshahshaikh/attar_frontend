import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from 'pg';
import { testDbConfig } from './test-db.js';

// P0-11 (docs/MULTITENANT_P0_PLAN.md): after migrations 011+012, the same
// SKU, slug and customer email may exist in two stores, while a duplicate
// inside ONE store still raises 23505. Self-seeding (both stores and their
// rows are inserted here) so it runs on an empty-schema test DB too.
// Everything runs inside a rolled-back transaction on an operator-named
// disposable test database:
//   $env:MT3_TEST_DATABASE_URL = 'postgres://USER:PASS@HOST:5432/TEST_DB'
//   node --test tests/integration/tenant/cross-store-uniques.test.js
// Requires 001-012 applied there. Skipped without the env var, or when the
// composite indexes are absent (012 not applied yet).

test('same SKU/slug/email can coexist across stores, not within one (rolled-back tx)', { skip: !process.env.MT3_TEST_DATABASE_URL }, async (t) => {
    const client = new Client(testDbConfig());
    await client.connect();
    try {
        const idx = await client.query(
            `SELECT indexname FROM pg_indexes WHERE schemaname='public' AND indexname IN ('products_store_slug_uniq','products_store_sku_lower_uniq','users_store_email_lower_uniq')`
        );
        if (idx.rows.length < 3) {
            t.skip('migration 012 composite indexes not present on this database yet');
            return;
        }
        await client.query('BEGIN');
        // Self-seed store A + store B with identical SKU/slug/email values.
        const SKU = 'ZZUNIQUE1';
        const SLUG = 'zz-unique-1';
        const EMAIL = 'zz@uniqueprobe.test';
        const storeA = (await client.query(
            `INSERT INTO public.stores (slug, name) VALUES ('zz-unique-probe-a', 'Unique Probe A') RETURNING id`
        )).rows[0].id;
        const storeB = (await client.query(
            `INSERT INTO public.stores (slug, name) VALUES ('zz-unique-probe-b', 'Unique Probe B') RETURNING id`
        )).rows[0].id;
        await client.query(
            `INSERT INTO public.products (name, sku, slug, brand, price, store_id)
             VALUES ('ZZ Unique Probe A', $1, $2, 'ZZ Brand', 10, $3)`,
            [SKU, SLUG, storeA]
        );
        await client.query(
            `INSERT INTO public.users (email, password_hash, role, full_name, phone, store_id)
             VALUES ($1, 'hash', 'customer', 'ZZ A', '9000000001', $2)`,
            [EMAIL, storeA]
        );

        // Same SKU + slug in store B: allowed by the composite uniques.
        const cloned = await client.query(
            `INSERT INTO public.products (name, sku, slug, brand, price, store_id)
             VALUES ('ZZ Unique Probe B', $1, $2, 'ZZ Brand', 10, $3) RETURNING id`,
            [SKU, SLUG, storeB]
        );
        assert.ok(cloned.rows[0].id, 'same SKU/slug inserted in the second store');

        // Same email in store B: allowed.
        const clonedUser = await client.query(
            `INSERT INTO public.users (email, password_hash, role, full_name, phone, store_id)
             VALUES ($1, 'hash', 'customer', 'ZZ B', '9000000009', $2) RETURNING id`,
            [EMAIL, storeB]
        );
        assert.ok(clonedUser.rows[0].id, 'same email inserted in the second store');

        // Same SKU again inside store B: still a unique violation.
        await assert.rejects(
            client.query(
                `INSERT INTO public.products (name, sku, slug, brand, price, store_id)
                 VALUES ('ZZ Unique Probe B dup', $1, $2, 'ZZ Brand', 10, $3)`,
                [SKU, SLUG, storeB]
            ),
            (err) => err.code === '23505'
        );
    } finally {
        await client.query('ROLLBACK').catch(() => {});
        await client.end();
    }
});
