import test from 'node:test';
import assert from 'node:assert/strict';

// P0-03 (docs/MULTITENANT_P0_PLAN.md): resolve-tenant middleware unit tests.
// Flag off must always resolve to store 1 with zero behaviour change; flag on
// resolves by Origin, then Host, then X-Store-Host against store_domains.
const { createResolveTenantMiddleware } = await import('../../../src/shared/middleware/resolve-tenant.js');
const { getCurrentStore, getCurrentStoreId } = await import('../../../src/shared/database/tenant-context.js');

const FALLBACK = { id: 1, slug: 'ms-fragrance' };
const STORE_9 = { id: 9, slug: 'other-store', host: 'shop.example.com' };

function mockRes() {
    return {
        statusCode: null,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; return this; },
    };
}

async function run(middleware, req) {
    const res = mockRes();
    let nextCalled = false;
    let storeInNext = null;
    await new Promise((resolve) => {
        middleware(req, res, () => {
            nextCalled = true;
            storeInNext = getCurrentStore();
            resolve();
        });
        // 404 path never calls next; settle on next tick if response written.
        setTimeout(resolve, 50);
    });
    return { res, nextCalled, storeInNext };
}

test('flag off always resolves to store 1 and never looks up the domain', async () => {
    let lookups = 0;
    const mw = createResolveTenantMiddleware({
        mode: 'off',
        fallbackStore: FALLBACK,
        lookupStoreByHost: async () => { lookups += 1; return STORE_9; },
    });
    const req = { headers: { origin: 'https://shop.example.com' }, path: '/api/products' };
    const { nextCalled, storeInNext } = await run(mw, req);
    assert.equal(nextCalled, true);
    assert.equal(lookups, 0);
    assert.equal(req.store.id, 1);
    assert.equal(storeInNext.id, 1);
    assert.equal(getCurrentStoreId(), null); // ALS does not leak outside the request
});

test('flag on matches the Origin hostname against store domains', async () => {
    const mw = createResolveTenantMiddleware({
        mode: 'on',
        fallbackStore: FALLBACK,
        lookupStoreByHost: async (host) => (host === 'shop.example.com' ? STORE_9 : null),
    });
    const req = { headers: { origin: 'https://shop.example.com:443', host: 'api.internal' }, path: '/api/products' };
    const { nextCalled, storeInNext } = await run(mw, req);
    assert.equal(nextCalled, true);
    assert.equal(req.store.id, 9);
    assert.equal(storeInNext.id, 9);
});

test('flag on falls back to Host, then X-Store-Host, when Origin misses', async () => {
    const seen = [];
    const mw = createResolveTenantMiddleware({
        mode: 'on',
        fallbackStore: FALLBACK,
        lookupStoreByHost: async (host) => { seen.push(host); return host === 'shop.example.com' ? STORE_9 : null; },
    });
    const byHost = await run(mw, { headers: { host: 'shop.example.com' }, path: '/api/products' });
    assert.equal(byHost.nextCalled, true);
    assert.equal(byHost.storeInNext.id, 9);

    seen.length = 0;
    const byHeader = await run(mw, {
        headers: { host: 'api.internal', 'x-store-host': 'shop.example.com' },
        path: '/api/products',
    });
    assert.equal(byHeader.nextCalled, true);
    assert.equal(byHeader.storeInNext.id, 9);
    // Host is tried first and misses; X-Store-Host then resolves the store
    // (its lookup may be served from the 60s cache, so assert the miss path).
    assert.ok(seen.includes('api.internal'));
});

test('flag on with an unknown domain responds 404 STORE_NOT_FOUND and skips next', async () => {
    const mw = createResolveTenantMiddleware({
        mode: 'on',
        fallbackStore: FALLBACK,
        lookupStoreByHost: async () => null,
    });
    const { res, nextCalled } = await run(mw, {
        headers: { origin: 'https://nope.example.net', host: 'api.internal' },
        path: '/api/products',
    });
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 404);
    assert.equal(res.body.success, false);
    assert.equal(res.body.code, 'STORE_NOT_FOUND');
});

test('flag on with localhost (local dev) resolves to the fallback store', async () => {
    let lookups = 0;
    const mw = createResolveTenantMiddleware({
        mode: 'on',
        fallbackStore: FALLBACK,
        lookupStoreByHost: async () => { lookups += 1; return null; },
    });
    const { nextCalled, storeInNext } = await run(mw, {
        headers: { origin: 'http://localhost:5173', host: 'localhost:5000' },
        path: '/api/products',
    });
    assert.equal(nextCalled, true);
    assert.equal(lookups, 0);
    assert.equal(storeInNext.id, 1);
});

test('webhook and health paths are exempt from domain resolution (fallback store)', async () => {
    let lookups = 0;
    const mw = createResolveTenantMiddleware({
        mode: 'on',
        fallbackStore: FALLBACK,
        lookupStoreByHost: async () => { lookups += 1; return null; },
    });
    for (const path of ['/api/webhooks/razorpay', '/api/health', '/api/health/db']) {
        const { nextCalled, storeInNext } = await run(mw, { headers: {}, path });
        assert.equal(nextCalled, true, `${path} reaches next`);
        assert.equal(storeInNext.id, 1, `${path} gets the fallback store`);
    }
    assert.equal(lookups, 0);
});
