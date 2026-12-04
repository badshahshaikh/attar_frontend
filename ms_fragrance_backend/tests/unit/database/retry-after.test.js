import test from 'node:test';
import assert from 'node:assert/strict';

import { retryAfterForUnavailable } from '../../../src/shared/middleware/retry-after.js';

function fakeResponse() {
    return {
        statusCode: 200,
        headers: {},
        set(name, value) {
            this.headers[name] = value;
        },
        status(code) {
            this.statusCode = code;
            return this;
        },
    };
}

test('every 503 response gets Retry-After: 2', () => {
    const res = fakeResponse();
    retryAfterForUnavailable({}, res, () => {});

    res.status(503);

    assert.equal(res.statusCode, 503);
    assert.equal(res.headers['Retry-After'], '2');
});

test('non-503 responses are untouched', () => {
    const res = fakeResponse();
    retryAfterForUnavailable({}, res, () => {});

    res.status(500);

    assert.equal(res.headers['Retry-After'], undefined);
});
