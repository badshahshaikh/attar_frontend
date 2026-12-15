import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// P0-06 leftover fix (MT3-07 step 1): create-admin.js must stamp store_id on
// new admins (default store 'ms-fragrance', overridable via --store <slug>
// or ADMIN_STORE_SLUG) instead of inserting NULL. Static source test (the
// script runs on import and would exit, so it is inspected, not executed —
// same pattern as migration-010.test.js).
const backendRoot = new URL('../../../', import.meta.url);
const source = readFileSync(fileURLToPath(new URL('create-admin.js', backendRoot)), 'utf8');

test('create-admin resolves the store slug from --store, env, or the ms-fragrance default', () => {
    assert.match(source, /--store/);
    assert.match(source, /ADMIN_STORE_SLUG/);
    assert.match(source, /'ms-fragrance'/);
});

test('create-admin looks the store up by slug and fails when it does not exist', () => {
    assert.match(source, /FROM stores WHERE slug = \$1/);
    assert.match(source, /Store not found/);
});

test('create-admin scopes the existing-user check and stamps store_id on insert', () => {
    assert.match(source, /store_id = \$3/);
    assert.match(source, /INSERT INTO users \(username, email, password_hash, role, store_id\)/);
});
