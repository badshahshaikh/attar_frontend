import test from 'node:test';
import assert from 'node:assert/strict';

import { parseAnalyticsQuery } from '../../../src/modules/analytics/analytics.validator.js';

test('defaults: limit 10 and lowStockThreshold 5', () => {
    const parsed = parseAnalyticsQuery({});
    assert.equal(parsed.limit, 10);
    assert.equal(parsed.lowStockThreshold, 5);
    assert.equal(parsed.compare, false);
});

test('limit is capped at 50', () => {
    assert.equal(parseAnalyticsQuery({ limit: '500' }).limit, 50);
    assert.equal(parseAnalyticsQuery({ limit: '25' }).limit, 25);
});

test('invalid limit is rejected', () => {
    assert.throws(() => parseAnalyticsQuery({ limit: '0' }), /limit must be a positive integer/);
    assert.throws(() => parseAnalyticsQuery({ limit: '-3' }), /limit must be a positive integer/);
    assert.throws(() => parseAnalyticsQuery({ limit: 'abc' }), /limit must be a positive integer/);
});

test('lowStockThreshold accepts zero and rejects negatives / non-integers', () => {
    assert.equal(parseAnalyticsQuery({ lowStockThreshold: '0' }).lowStockThreshold, 0);
    assert.throws(() => parseAnalyticsQuery({ lowStockThreshold: '-1' }), /lowStockThreshold/);
    assert.throws(() => parseAnalyticsQuery({ lowStockThreshold: '2.5' }), /lowStockThreshold/);
});

test('invalid granularity and compare are rejected', () => {
    assert.throws(() => parseAnalyticsQuery({ granularity: 'hour' }), /Invalid granularity/);
    assert.throws(() => parseAnalyticsQuery({ compare: 'yes' }), /compare must be a boolean/);
    assert.equal(parseAnalyticsQuery({ compare: 'true' }).compare, true);
});