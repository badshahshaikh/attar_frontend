import test from 'node:test';
import assert from 'node:assert/strict';
import { createCorsOriginHandler } from '../../../src/config/cors.js';

// P0-09 (docs/MULTITENANT_P0_PLAN.md): dynamic CORS — verified store domains
// (active store) allowed in addition to the static allowlist, only when
// TENANT_MODE=on; unknown origins rejected (403) with a rate-limited log;
// never "*".

function callHandler(handler, origin) {
    return new Promise((resolve) => {
        handler(origin, (err, allowed) => resolve({ err, allowed }));
    });
}

test('static allowlist still passes; dynamic store domain passes only when mode on', async () => {
    let lookups = 0;
    const lookup = async (host, storeId) => { lookups += 1; return host === 'shop.example.com' && storeId === 9; };

    const onHandler = createCorsOriginHandler({
        allowedOrigins: ['https://static.example.com'],
        tenantMode: 'on',
        storeId: 9,
        lookupStoreDomain: lookup,
    });
    assert.equal((await callHandler(onHandler, 'https://static.example.com')).allowed, 'https://static.example.com');
    assert.equal((await callHandler(onHandler, 'https://shop.example.com')).allowed, 'https://shop.example.com');
    const otherStore = await callHandler(onHandler, 'https://other.example.com');
    assert.equal(otherStore.err?.statusCode, 403);

    lookups = 0;
    const offHandler = createCorsOriginHandler({
        allowedOrigins: ['https://static.example.com'],
        tenantMode: 'off',
        storeId: 9,
        lookupStoreDomain: lookup,
    });
    assert.equal((await callHandler(offHandler, 'https://static.example.com')).allowed, 'https://static.example.com');
    const dynOff = await callHandler(offHandler, 'https://shop.example.com');
    assert.equal(dynOff.err?.statusCode, 403, 'flag off keeps the legacy static-only behaviour');
    assert.equal(lookups, 0, 'flag off never queries store domains');
});

test('no-Origin requests pass (non-browser clients), wildcard origin is never reflected', async () => {
    const handler = createCorsOriginHandler({ allowedOrigins: [], tenantMode: 'on', lookupStoreDomain: async () => true });
    assert.equal((await callHandler(handler, undefined)).allowed, true);
    const star = await callHandler(handler, '*');
    assert.notEqual(star.allowed, '*');
    assert.equal(star.err?.statusCode, 403);
});

test('rejections are logged at most once per origin per window', async () => {
    let now = 1_000_000;
    const rejections = [];
    const handler = createCorsOriginHandler({
        allowedOrigins: [],
        tenantMode: 'on',
        lookupStoreDomain: async () => false,
        onReject: (hostname) => rejections.push(hostname),
        now: () => now,
    });

    await callHandler(handler, 'https://bad.example.com');
    await callHandler(handler, 'https://bad.example.com');
    await callHandler(handler, 'https://bad.example.com');
    assert.deepEqual(rejections, ['bad.example.com']);

    now += 61_000;
    await callHandler(handler, 'https://bad.example.com');
    assert.deepEqual(rejections, ['bad.example.com', 'bad.example.com']);
});
