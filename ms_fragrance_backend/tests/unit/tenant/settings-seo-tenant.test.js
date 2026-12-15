import test from 'node:test';
import assert from 'node:assert/strict';
import { createSettingsRepository } from '../../../src/modules/settings/settings.repository.js';
import { createSeoRepository } from '../../../src/modules/seo/seo.repository.js';
import { runWithStore } from '../../../src/shared/database/tenant-context.js';

// P0-04 (docs/MULTITENANT_P0_PLAN.md): settings + SEO repositories must scope
// every statement by store_id from the ALS tenant context. These unit tests
// capture the SQL/params each repository emits under a fake store-9 context
// and under store 1; the rolled-back-DB variant lives in
// tests/integration/tenant/settings-seo-leak.test.js.

function recordingQuery(canned = {}) {
    const calls = [];
    const query = async (text, values) => {
        calls.push({ text: String(text), values });
        return { rows: canned.rows ?? [{ id: 1 }] };
    };
    return { calls, query };
}

const asStore = (id, fn) => runWithStore({ id, slug: `store-${id}` }, fn);

test('settings getByKey is scoped to the current store', async () => {
    const { calls, query } = recordingQuery({ rows: [{ setting_value: { brand: { name: 'Other' } } }] });
    const repo = createSettingsRepository({ query });

    const value = await asStore(9, () => repo.getByKey('footer'));
    assert.equal(value.brand.name, 'Other');
    assert.match(calls[0].text, /store_id\s*=\s*\$2/);
    assert.deepEqual(calls[0].values, ['footer', 9]);
});

test('settings upsert stamps store_id on insert', async () => {
    const { calls, query } = recordingQuery({ rows: [{ setting_value: {} }] });
    const repo = createSettingsRepository({ query });

    await asStore(9, () => repo.upsert('footer', { brand: { name: 'Other' } }));
    assert.match(calls[0].text, /INSERT INTO website_settings \(setting_key, setting_value, store_id, updated_at\)/);
    // P0-11: conflict target is the composite unique from migration 012.
    assert.match(calls[0].text, /ON CONFLICT \(store_id, setting_key\)/);
    assert.deepEqual(calls[0].values, ['footer', { brand: { name: 'Other' } }, 9]);
});

test('settings falls back to store 1 when no tenant context is present', async () => {
    const { calls, query } = recordingQuery({ rows: [] });
    const repo = createSettingsRepository({ query });

    await repo.getByKey('footer');
    assert.deepEqual(calls[0].values, ['footer', 1]);
});

test('seo reads are scoped to the current store', async () => {
    const { calls, query } = recordingQuery({ rows: [{ id: 1, route_path: '/shop' }] });
    const repo = createSeoRepository({ query });

    await asStore(9, () => repo.getByRoute('/shop'));
    assert.match(calls.at(-1).text, /store_id\s*=\s*\$2/);
    assert.deepEqual(calls.at(-1).values, ['/shop', 9]);

    await asStore(9, () => repo.getPublicByRoute('/shop'));
    assert.match(calls.at(-1).text, /store_id\s*=\s*\$2/);
    assert.deepEqual(calls.at(-1).values, ['/shop', 9]);

    await asStore(9, () => repo.getByProductId(42));
    assert.match(calls.at(-1).text, /store_id\s*=\s*\$2/);
    assert.deepEqual(calls.at(-1).values, [42, 9]);

    await asStore(9, () => repo.listPublished());
    assert.match(calls.at(-1).text, /store_id\s*=\s*\$1/);
    assert.deepEqual(calls.at(-1).values, [9]);

    await asStore(9, () => repo.getAll());
    assert.match(calls.at(-1).text, /store_id\s*=\s*\$1/);
    assert.deepEqual(calls.at(-1).values, [9]);
});

test('seo insert stamps store_id and writes are scoped to the current store', async () => {
    const { calls, query } = recordingQuery({ rows: [{ id: 3, route_path: '/shop' }] });
    const repo = createSeoRepository({ query });

    await asStore(9, () => repo.insert({ page_type: 'shop', route_path: '/shop', seo_title: 'Shop' }));
    assert.match(calls.at(-1).text, /INSERT INTO seo_settings \([^)]*store_id[^)]*\)/);
    assert.equal(calls.at(-1).values.at(-1), 9);

    await asStore(9, () => repo.updateByRoute('/shop', { seo_title: 'New' }));
    assert.match(calls.at(-1).text, /store_id\s*=\s*\$3/);
    assert.deepEqual(calls.at(-1).values, ['New', '/shop', 9]);

    await asStore(9, () => repo.deleteByRoute('/shop'));
    assert.match(calls.at(-1).text, /store_id\s*=\s*\$2/);
    assert.deepEqual(calls.at(-1).values, ['/shop', 9]);
});
