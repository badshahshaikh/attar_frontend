import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from 'pg';
import { createCatalogRepository } from '../../../src/modules/catalog/catalog.repository.js';
import { createProductRepository } from '../../../src/modules/products/product.repository.js';
import { toPersistenceValues } from '../../../src/modules/products/product.mapper.js';
import { runWithStore } from '../../../src/shared/database/tenant-context.js';

// P0-05 leak test: fake store 9 brand/category/product seeded in a
// rolled-back transaction must be invisible to store-1 repository calls
// (list, get-by-id, search, update, delete, bulk update by guessed id),
// and vice versa. NOTE: same SKU/slug in two stores still collides on the
// global uniques until migration 012 (P0-11), so the probe uses distinct
// values — invisibility, not coexistence, is proven here.
//
// Runs ONLY against an operator-named disposable test database:
//   $env:MT3_TEST_DATABASE_URL = 'postgres://USER:PASS@HOST:5432/TEST_DB'
//   node --test tests/integration/tenant/catalog-leak.test.js
// Requires migrations 001-010 applied there. Skipped otherwise.

test('catalog/product repositories never cross stores (rolled-back tx)', { skip: !process.env.MT3_TEST_DATABASE_URL }, async () => {
    const client = new Client({ connectionString: process.env.MT3_TEST_DATABASE_URL, ssl: { rejectUnauthorized: false } });
    await client.connect();
    try {
        await client.query('BEGIN');
        const query = (text, values) => client.query(text, values);
        const catalog = createCatalogRepository({ query });
        const products = createProductRepository({ query });
        const asStore = (id, fn) => runWithStore({ id, slug: `store-${id}` }, fn);

        const store9 = (await client.query(
            `INSERT INTO public.stores (slug, name) VALUES ('zz-leak-probe-9', 'Leak Probe 9') RETURNING id`
        )).rows[0].id;
        const brand9 = (await client.query(
            `INSERT INTO public.brands (name, store_id) VALUES ('ZZ Leak Brand 9', $1) RETURNING id`, [store9]
        )).rows[0].id;
        const cat9 = (await client.query(
            `INSERT INTO public.categories (name, store_id) VALUES ('ZZ Leak Cat 9', $1) RETURNING id`, [store9]
        )).rows[0].id;
        const prod9 = (await client.query(
            `INSERT INTO public.products (name, sku, slug, brand, price, store_id)
             VALUES ('ZZ Leak Product 9', 'ZZLEAK9', 'zz-leak-product-9', 'ZZ Leak Brand 9', 10, $1) RETURNING id`,
            [store9]
        )).rows[0].id;

        // Store 1 cannot see or touch store 9 rows.
        assert.equal((await asStore(1, () => catalog.getAllBrands())).some((b) => b.name === 'ZZ Leak Brand 9'), false);
        assert.equal(await asStore(1, () => catalog.getBrandById(brand9)), null);
        assert.equal(await asStore(1, () => catalog.updateBrand(brand9, 'Hijacked')), null);
        assert.equal(await asStore(1, () => catalog.deleteBrand(brand9)), null);
        assert.equal(await asStore(1, () => catalog.getCategoryById(cat9)), null);
        assert.equal(await asStore(1, () => catalog.deleteCategory(cat9)), null);

        assert.equal(await asStore(1, () => products.findById(prod9)), null);
        assert.equal(await asStore(1, () => products.findImageById(prod9)), null);
        const searched = await asStore(1, () => products.findAll({ limit: 10, page: 1, search: 'ZZ Leak' }));
        assert.equal(searched.total, 0);
        assert.equal(await asStore(1, () => products.update(prod9, { name: 'Hijacked' })), null);
        assert.equal(await asStore(1, () => products.delete(prod9)), null);
        const bulkUpdated = await asStore(1, () => products.bulkUpdate(
            [{ id: prod9, values: toPersistenceValues({ name: 'Hijacked', price: 1, brand: 'ZZ Leak Brand 9' }) }],
            client
        ));
        assert.equal(bulkUpdated.length, 0, 'bulk update by guessed id touches no store-9 row');

        // Store 1 create stamps store_id=1.
        const created = await asStore(1, () => products.create(toPersistenceValues({
            name: 'ZZ Store One Product', price: 5, brand: 'ZZ Brand', sku: 'ZZSTORE1', slug: 'zz-store-one-product',
        })));
        assert.ok(created.id);
        const stamp = await client.query(`SELECT store_id FROM public.products WHERE id = $1`, [created.id]);
        assert.equal(Number(stamp.rows[0].store_id), 1);

        // Store 9 sees its own rows; store-9 rows intact after store-1 attempts.
        assert.equal((await asStore(store9, () => catalog.getBrandById(brand9))).name, 'ZZ Leak Brand 9');
        assert.equal((await asStore(store9, () => products.findById(prod9))).name, 'ZZ Leak Product 9');
        const intact = await client.query(`SELECT name FROM public.products WHERE id = $1`, [prod9]);
        assert.equal(intact.rows[0].name, 'ZZ Leak Product 9');
    } finally {
        await client.query('ROLLBACK').catch(() => {});
        await client.end();
    }
});
