import test from 'node:test';
import assert from 'node:assert/strict';

import { normalizePhone } from '../../../src/shared/phone.js';

test('normalizePhone strips +91, spaces, dashes and a leading trunk 0', () => {
    assert.equal(normalizePhone('+91 98765 43210'), '9876543210');
    assert.equal(normalizePhone('91-98765-43210'), '9876543210');
    assert.equal(normalizePhone('09876543210'), '9876543210');
    assert.equal(normalizePhone('98765 43210'), '9876543210');
    assert.equal(normalizePhone('98765-43210'), '9876543210');
    assert.equal(normalizePhone('0091 98765 43210'), '9876543210');
});

test('normalizePhone keeps short input for the validator to reject and maps empty input to empty', () => {
    assert.equal(normalizePhone('9876'), '9876');
    assert.equal(normalizePhone('123'), '123');
    assert.equal(normalizePhone(''), '');
    assert.equal(normalizePhone(null), '');
    assert.equal(normalizePhone(undefined), '');
    assert.equal(normalizePhone('not a phone'), '');
});
