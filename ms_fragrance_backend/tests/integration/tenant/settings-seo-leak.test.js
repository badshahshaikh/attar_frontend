import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from 'pg';
import { createSettingsRepository } from '../../../src/modules/settings/settings.repository.js';
import { createSeoRepository } from '../../../src/modules/seo/seo.repository.js';
import { runWithStore } from '../../../src/shared/database/tenant-context.js';

// P0-04 leak test (docs/MULTITENANT_P0_PLAN.md): a fake store 9 seeded in a
// rolled-back transaction must be invisible to store-1 repository calls and
// vice versa for settings + SEO.
//
// Runs ONLY against a disposable test database named by the operator:
//   $env:MT3_TEST_DATABASE_URL = 'postgres://USER:PASS@HOST:5432/TEST_DB'
//   node --test tests/integration/tenant/settings-seo-leak.test.js
// The test database must have migrations 001-010 applied. Skipped otherwise.
// Everything happens inside one transaction that rolls back — no rows persist.

test('settings/seo repositories never cross stores (rolled-back tx)', { skip: !process.env.MT3_TEST_DATABASE_URL }, async () => {
    const client = new Client({ connectionString: process.env.MT3_TEST_DATABASE_URL, ssl: { rejectUnauthorized: false } });
    await client.connect();
    try {
        await client.query('BEGIN');
        const query = (text, values) => client.query(text, values);
        const settingsRepo = createSettingsRepository({ query });
        const seoRepo = createSeoRepository({ query });
        const asStore = (id, fn) => runWithStore({ id, slug: `store-${id}` }, fn);

        // Fake store 9 + its rows (distinct keys/routes: global uniques still
        // apply until migration 012).
        const store9 = (await client.query(
            `INSERT INTO public.stores (slug, name) VALUES ('zz-leak-probe-9', 'Leak Probe 9') RETURNING id`
        )).rows[0].id;
        await client.query(
            `INSERT INTO public.website_settings (setting_key, setting_value, store_id) VALUES ('zz-leak-probe', '{"brand":{"name":"Store Nine"}}'::jsonb, $1)`,
            [store9]
        );
        await client.query(
            `INSERT INTO public.seo_settings (page_type, route_path, seo_title, store_id) VALUES ('shop', '/zz-leak-probe-9', 'Store Nine SEO', $1)`,
            [store9]
        );

        // Store 1 context cannot see store 9, and cannot write over it.
        assert.equal(await asStore(1, () => settingsRepo.getByKey('zz-leak-probe')), null);
        assert.equal(await asStore(1, () => seoRepo.getByRoute('/zz-leak-probe-9')), null);
        assert.equal(await asStore(1, () => seoRepo.updateByRoute('/zz-leak-probe-9', { seo_title: 'Hijacked' })), null);
        assert.equal(await asStore(1, () => seoRepo.deleteByRoute('/zz-leak-probe-9')), null);

        // Store 9 context sees exactly its own rows.
        const probe = await asStore(store9, () => settingsRepo.getByKey('zz-leak-probe'));
        assert.equal(probe.brand.name, 'Store Nine');
        const seo = await asStore(store9, () => seoRepo.getByRoute('/zz-leak-probe-9'));
        assert.equal(seo.seo_title, 'Store Nine SEO');

        // Store-1 rows are unaffected by store-9 reads above (direct check).
        const intact = await client.query(`SELECT seo_title FROM public.seo_settings WHERE route_path = '/zz-leak-probe-9'`);
        assert.equal(intact.rows[0].seo_title, 'Store Nine SEO');
    } finally {
        await client.query('ROLLBACK').catch(() => {});
        await client.end();
    }
});
