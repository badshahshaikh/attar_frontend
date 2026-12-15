import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Static verification of migration 010 (P0-02 from docs/MULTITENANT_P0_PLAN.md).
// The migration is never executed here — it is inspected so the suite proves
// it is additive (existing code/tables untouched) and stamps every existing
// row with store 1. The SQL itself is dry-run only against a test database
// named by the operator (see commands in the migration header).
const backendRoot = new URL('../../../', import.meta.url);
const migrationSource = readFileSync(
    fileURLToPath(new URL('migrations/010_tenant_stores_and_nullable_store_id.sql', backendRoot)),
    'utf8'
);

const TENANT_TABLES = [
    'products',
    'users',
    'website_settings',
    'brands',
    'categories',
    'addresses',
    'orders',
    'order_items',
    'customer_cart_items',
    'customer_wishlist',
    'returns',
    'return_items',
    'return_status_history',
    'return_refunds',
    'seo_settings',
];

test('010 creates stores and store_domains idempotently', () => {
    assert.match(migrationSource, /CREATE TABLE IF NOT EXISTS stores \(/);
    assert.match(migrationSource, /CREATE TABLE IF NOT EXISTS store_domains \(/);
    assert.match(migrationSource, /store_id BIGINT NOT NULL REFERENCES stores\(id\)/);
    assert.match(migrationSource, /host TEXT NOT NULL UNIQUE/);
});

test('010 seeds store 1 (ms-fragrance) with current prefixes and domains', () => {
    assert.match(migrationSource, /'ms-fragrance'/);
    assert.match(migrationSource, /'MSF'/);
    assert.match(migrationSource, /'RMA'/);
    assert.match(migrationSource, /'INV'/);
    assert.match(migrationSource, /ON CONFLICT \(slug\) DO NOTHING/);
    assert.match(migrationSource, /'msfragrance\.in'/);
    assert.match(migrationSource, /'www\.msfragrance\.in'/);
});

test('010 adds a nullable store_id referencing stores to all 15 tenant tables', () => {
    for (const table of TENANT_TABLES) {
        assert.match(
            migrationSource,
            new RegExp(`ALTER TABLE public\\.${table} ADD COLUMN IF NOT EXISTS store_id BIGINT REFERENCES stores\\(id\\)`),
            `${table} gains a nullable store_id`
        );
    }
});

test('010 backfills every existing row to store 1', () => {
    for (const table of TENANT_TABLES) {
        assert.match(
            migrationSource,
            new RegExp(`UPDATE public\\.${table} SET store_id = \\(SELECT id FROM stores WHERE slug = 'ms-fragrance'\\) WHERE store_id IS NULL`),
            `${table} rows are stamped with store 1`
        );
    }
});

test('010 adds non-unique store indexes on the hot tables', () => {
    for (const index of ['orders_store_idx', 'products_store_idx', 'users_store_idx', 'seo_settings_store_idx']) {
        assert.match(migrationSource, new RegExp(`CREATE INDEX IF NOT EXISTS ${index}`), `${index} is created`);
    }
});

test('010 is purely additive — nothing is dropped, narrowed or made NOT NULL', () => {
    assert.doesNotMatch(migrationSource, /\bDROP\s+(TABLE|COLUMN|INDEX|CONSTRAINT)\b/i);
    assert.doesNotMatch(migrationSource, /SET NOT NULL/);
    assert.doesNotMatch(migrationSource, /DELETE\s+FROM/i);
});
