import test from 'node:test';
import assert from 'node:assert/strict';

import { createAnalyticsCache } from '../../../src/modules/analytics/analytics.cache.js';

test('analytics cache returns values until the TTL expires', () => {
    let now = 1_000;
    const cache = createAnalyticsCache({ ttlSeconds: 60, now: () => now });

    cache.set('summary:{}:admin', { current: { totalOrders: 3 } });
    assert.deepEqual(cache.get('summary:{}:admin'), { current: { totalOrders: 3 } });

    now += 59_999;
    assert.deepEqual(cache.get('summary:{}:admin'), { current: { totalOrders: 3 } });

    now += 1;
    assert.equal(cache.get('summary:{}:admin'), undefined, 'entry expires at 60s');
    assert.equal(cache.size, 0, 'expired entry is pruned on read');
});

test('ANALYTICS_CACHE_TTL_SECONDS=0 disables the cache', () => {
    const cache = createAnalyticsCache({ ttlSeconds: 0 });

    assert.equal(cache.enabled, false);
    cache.set('products:{}:admin', { best: [] });
    assert.equal(cache.get('products:{}:admin'), undefined);
});

test('clear drops every cached entry', () => {
    const cache = createAnalyticsCache({ ttlSeconds: 60 });

    cache.set('a', 1);
    cache.set('b', 2);
    assert.equal(cache.size, 2);

    cache.clear();
    assert.equal(cache.size, 0);
    assert.equal(cache.get('a'), undefined);
});
