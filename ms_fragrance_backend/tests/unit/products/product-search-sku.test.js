import test from 'node:test';
import assert from 'node:assert/strict';
import { buildProductWhere } from '../../../src/modules/products/product.query-builder.js';

test('product search includes SKU alongside product name and catalog text', () => {
    const { where, values } = buildProductWhere({ search: 'ATTAR-001' });

    assert.match(where, /name ILIKE \$1/);
    assert.match(where, /sku ILIKE \$1/);
    assert.deepEqual(values, ['%ATTAR-001%']);
});
