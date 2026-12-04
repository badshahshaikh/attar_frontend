import test from 'node:test';
import assert from 'node:assert/strict';

import { createAnalyticsController, buildCacheKey } from '../../../src/modules/analytics/analytics.controller.js';
import { createAnalyticsCache } from '../../../src/modules/analytics/analytics.cache.js';

function response() {
    return {
        statusCode: 200,
        body: undefined,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        },
    };
}

function controllerWith(getSummaryUseCase, cache) {
    return createAnalyticsController({
        getSummaryUseCase,
        getRevenueUseCase: { execute: async () => ({}) },
        getOrderStatusUseCase: { execute: async () => ({}) },
        getCustomersUseCase: { execute: async () => ({}) },
        getProductsUseCase: { execute: async () => ({}) },
        getRefundsUseCase: { execute: async () => ({}) },
        cache,
    });
}

test('successful analytics responses are cached by endpoint + normalized query + admin scope', async () => {
    let calls = 0;
    const summary = {
        execute: async () => {
            calls += 1;
            return { current: { totalOrders: 1 } };
        },
    };
    const controller = controllerWith(summary, createAnalyticsCache({ ttlSeconds: 60 }));
    const req = { query: { range: 'last7' } };

    const first = response();
    await controller.summary(req, first);
    const second = response();
    await controller.summary(req, second);

    assert.equal(calls, 1, 'second request served from cache');
    assert.deepEqual(second.body, first.body);
    assert.equal(
        buildCacheKey('summary', { b: 2, a: '  x  ' }),
        'summary:{"a":"x","b":2}:admin'
    );
});

test('analytics errors are never cached', async () => {
    let calls = 0;
    const summary = {
        execute: async () => {
            calls += 1;
            throw new Error('db down');
        },
    };
    const controller = controllerWith(summary, createAnalyticsCache({ ttlSeconds: 60 }));
    const req = { query: { range: 'last7' } };

    const first = response();
    await controller.summary(req, first);
    const second = response();
    await controller.summary(req, second);

    assert.equal(calls, 2, 'failed request must not populate the cache');
    assert.equal(first.statusCode, 500);
    assert.equal(second.statusCode, 500);
});
