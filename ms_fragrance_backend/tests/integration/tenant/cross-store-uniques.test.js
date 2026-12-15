import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from 'pg';

// P0-11 (docs/MULTITENANT_P0_PLAN.md): after migrations 011+012, the same
// SKU, slug and customer email may exist in store 1 and store 9, while a
// duplicate inside ONE store still raises 23505. Everything runs inside a
// rolled-back transaction on an operator-named disposable test database:
//   $env:MT3_TEST_DATABASE_URL = 'postgres://USER:PASS@HOST:5432/TEST_DB'
//   node --test tests/integration/tenant/cross-store-uniques.test.js
// Requires 001-012 applied there. Skipped without the env var, or when the
// composite indexes are absent (012 not applied yet).

test('same SKU/slug/email can coexist across stores, not within one (rolled-back tx)', { skip: !process.env.MT3_TEST_DATABASE_URL }, async (t) => {
    const client = new Client({ connectionString: process.env.MT3_TEST_DATABASE_URL, ssl: { rejectUnauthorized: false } });
    await client.connect();
    try {
        const idx = await client.query(
            `SELECT indexname FROM pg_indexes WHERE schemaname='public' AND indexname IN ('products_store_slug_uniq','products_store_sku_lower_uniq','users_store_email_lower_uniq')`
        );
        if (idx.rows.length < 3) {
            t.skip('migration 012 composite indexes not present on this database yet');
            return;
        }
        const seed = (await client.query(
            `SELECT (SELECT sku FROM public.products WHERE store_id = 1 AND sku IS NOT NULL AND slug IS NOT NULL ORDER BY id LIMIT 1) AS sku,
                    (SELECT slug FROM public.products WHERE store_id = 1 AND sku IS NOT NULL AND slug IS NOT NULL ORDER BY id LIMIT 1) AS slug,
                    (SELECT email FROM public.users WHERE store_id = 1 AND role = 'customer' AND email IS NOT NULL ORDER BY id LIMIT 1) AS email`
        )).rows[0];
        if (!seed.sku || !seed.slug || !seed.email) {
            t.skip('test DB lacks a store-1 product with SKU/slug or a customer email to clone');
            return;
        }

        await client.query('BEGIN');
        const store9 = (await client.query(
            `INSERT INTO public.stores (slug, name) VALUES ('zz-unique-probe-9', 'Unique Probe 9') RETURNING id`
        )).rows[0].id;

        // Same SKU + slug in store 9: allowed by the composite uniques.
        const cloned = await client.query(
            `INSERT INTO public.products (name, sku, slug, brand, price, store_id)
             VALUES ('ZZ Unique Probe 9', $1, $2, 'ZZ Brand', 10, $3) RETURNING id`,
            [seed.sku, seed.slug, store9]
        );
        assert.ok(cloned.rows[0].id, 'same SKU/slug inserted in store 9');

        // Same email in store 9: allowed.
        const clonedUser = await client.query(
            `INSERT INTO public.users (email, password_hash, role, full_name, phone, store_id)
             VALUES ($1, 'hash', 'customer', 'ZZ Nine', '9000000009', $2) RETURNING id`,
            [seed.email, store9]
        );
        assert.ok(clonedUser.rows[0].id, 'same email inserted in store 9');

        // Same SKU again inside store 9: still a unique violation.
        await assert.rejects(
            client.query(
                `INSERT INTO public.products (name, sku, slug, brand, price, store_id)
                 VALUES ('ZZ Unique Probe 9 dup', $1, $2, 'ZZ Brand', 10, $3)`,
                [seed.sku, seed.slug, store9]
            ),
            (err) => err.code === '23505'
        );
    } finally {
        await client.query('ROLLBACK').catch(() => {});
        await client.end();
    }
});
