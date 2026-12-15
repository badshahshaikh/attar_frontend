import test from 'node:test';
import assert from 'node:assert/strict';
import { createCatalogRepository } from '../../../src/modules/catalog/catalog.repository.js';
import { createProductRepository } from '../../../src/modules/products/product.repository.js';
import { buildProductWhere } from '../../../src/modules/products/product.query-builder.js';
import { runWithStore } from '../../../src/shared/database/tenant-context.js';

// P0-04 pattern (P0-05): catalog + product repositories must scope every
// statement by ALS store_id. Fake query records SQL/params; the rolled-back
// DB variant is tests/integration/tenant/catalog-leak.test.js.

function recordingQuery() {
    const calls = [];
    const query = async (text, values) => {
        calls.push({ text: String(text), values });
        if (String(text).includes('COUNT(*)')) return { rows: [{ total: 0 }] };
        return { rows: [{ id: 5 }] };
    };
    return { calls, query };
}

const asStore = (id, fn) => runWithStore({ id, slug: `store-${id}` }, fn);
const last = (calls) => calls.at(-1);

test('catalog brands/categories are scoped to the current store', async () => {
    const { calls, query } = recordingQuery();
    const repo = createCatalogRepository({ query });

    await asStore(9, () => repo.getAllBrands());
    assert.match(last(calls).text, /store_id\s*=\s*\$1/);
    assert.deepEqual(last(calls).values, [9]);

    await asStore(9, () => repo.getBrandById(5));
    assert.match(last(calls).text, /store_id\s*=\s*\$2/);
    assert.deepEqual(last(calls).values, [5, 9]);

    await asStore(9, () => repo.createBrand('Other Brand'));
    assert.match(last(calls).text, /INSERT INTO brands \(name, store_id\)/);
    assert.deepEqual(last(calls).values, ['Other Brand', 9]);

    await asStore(9, () => repo.updateBrand(5, 'Renamed'));
    assert.match(last(calls).text, /store_id\s*=\s*\$3/);
    assert.deepEqual(last(calls).values, ['Renamed', 5, 9]);

    await asStore(9, () => repo.deleteBrand(5));
    assert.match(last(calls).text, /store_id\s*=\s*\$2/);
    assert.deepEqual(last(calls).values, [5, 9]);

    await asStore(9, () => repo.getAllCategories());
    assert.match(last(calls).text, /store_id\s*=\s*\$1/);
    assert.deepEqual(last(calls).values, [9]);

    await asStore(9, () => repo.createCategory('Other Cat'));
    assert.match(last(calls).text, /INSERT INTO categories \(name, store_id\)/);
    assert.deepEqual(last(calls).values, ['Other Cat', 9]);

    await asStore(9, () => repo.getCategoryById(5));
    assert.deepEqual(last(calls).values, [5, 9]);

    await asStore(9, () => repo.updateCategory(5, 'Renamed'));
    assert.deepEqual(last(calls).values, ['Renamed', 5, 9]);

    await asStore(9, () => repo.deleteCategory(5));
    assert.deepEqual(last(calls).values, [5, 9]);
});

test('buildProductWhere places store_id first and shifts search params', () => {
    const { where, values } = buildProductWhere({ search: 'attar' }, 9);
    assert.match(where, /store_id = \$1/);
    assert.match(where, /name ILIKE \$2/);
    assert.deepEqual(values, [9, '%attar%']);

    // No store argument: legacy behaviour for direct callers/tests.
    const legacy = buildProductWhere({ search: 'attar' });
    assert.doesNotMatch(legacy.where, /store_id/);
    assert.deepEqual(legacy.values, ['%attar%']);
});

test('product reads/writes are scoped to the current store', async () => {
    const { calls, query } = recordingQuery();
    const repo = createProductRepository({ query });

    await asStore(9, () => repo.findAll({ limit: 10, page: 1 }));
    assert.match(calls[0].text, /store_id = \$1/);
    assert.equal(calls[0].values[0], 9);

    await asStore(9, () => repo.findById(5));
    assert.match(last(calls).text, /store_id\s*=\s*\$2/);
    assert.deepEqual(last(calls).values, [5, 9]);

    await asStore(9, () => repo.findImageById(5));
    assert.match(last(calls).text, /store_id\s*=\s*\$2/);
    assert.deepEqual(last(calls).values, [5, 9]);

    await asStore(9, () => repo.update(5, { name: 'Renamed' }));
    assert.match(last(calls).text, /store_id\s*=\s*\$3/);
    assert.deepEqual(last(calls).values, ['Renamed', 5, 9]);

    await asStore(9, () => repo.delete(5));
    assert.match(last(calls).text, /store_id\s*=\s*\$2/);
    assert.deepEqual(last(calls).values, [5, 9]);

    await asStore(9, () => repo.updateStockStatus(5, false));
    assert.match(last(calls).text, /store_id\s*=\s*\$3/);
    assert.deepEqual(last(calls).values, [false, 5, 9]);

    const fakeClient = { query: async (text, values) => { calls.push({ text: String(text), values }); return { rows: [{ id: 5 }] }; } };
    await asStore(9, () => repo.findImagesByIds([5], fakeClient));
    assert.match(last(calls).text, /store_id\s*=\s*\$2/);
    assert.deepEqual(last(calls).values, [[5], 9]);

    await asStore(9, () => repo.deleteProductsByIds([5], fakeClient));
    assert.match(last(calls).text, /store_id\s*=\s*\$2/);
    assert.deepEqual(last(calls).values, [[5], 9]);
});

test('product create/bulk paths stamp store_id as the final value', async () => {
    const { calls, query } = recordingQuery();
    const repo = createProductRepository({ query });
    const values35 = Array.from({ length: 35 }, () => null);

    await asStore(9, () => repo.create(values35));
    assert.match(last(calls).text, /INSERT INTO products \([^)]*store_id[^)]*\)/);
    assert.equal(last(calls).values.length, 36);
    assert.equal(last(calls).values.at(-1), 9);

    const fakeClient = { query: async (text, values) => { calls.push({ text: String(text), values }); return { rows: [{ id: 5 }] }; } };
    await asStore(9, () => repo.bulkCreate([values35], fakeClient));
    assert.match(last(calls).text, /store_id/);
    assert.equal(last(calls).values.at(-1), 9);

    await asStore(9, () => repo.bulkUpdate([{ id: 5, values: values35 }], fakeClient));
    assert.match(last(calls).text, /store_id\s*=\s*\$37/);
    assert.deepEqual(last(calls).values.slice(-2), [5, 9]);
});

test('product repositories fall back to store 1 without tenant context', async () => {
    const { calls, query } = recordingQuery();
    const repo = createProductRepository({ query });

    await repo.findById(5);
    assert.deepEqual(last(calls).values, [5, 1]);
});
