import test from 'node:test';
import assert from 'node:assert/strict';

import GetProductsUseCase from '../../../src/modules/analytics/application/use-cases/GetProductsUseCase.js';

const WINDOW = {
    from: new Date('2026-11-01T00:00:00.000Z'),
    to: new Date('2026-11-08T00:00:00.000Z'),
};

function repo(overrides = {}) {
    return {
        getProductSales: async () => [],
        getCategorySales: async () => [],
        getLowStock: async () => [],
        getOutOfStock: async () => [],
        ...overrides,
    };
}

test('products use case returns best, worst, categories and stock lists', async () => {
    const best = [{ productId: 3, name: 'Oud Royale', quantity: 20, revenue: 40000 }];
    const worst = [{ productId: 8, name: 'Musk Soft', quantity: 1, revenue: 500 }];
    const categories = [{ category: 'Attar', quantity: 60, revenue: 90000 }];
    const lowStock = [{ productId: 5, name: 'Amber', stockQuantity: 2, inStock: true }];
    const outOfStock = [{ productId: 9, name: 'Oud Noir', stockQuantity: 0, inStock: false }];

    const useCase = new GetProductsUseCase(
        repo({
            getProductSales: async (_f, _t, { order }) => (order === 'desc' ? best : worst),
            getCategorySales: async () => categories,
            getLowStock: async () => lowStock,
            getOutOfStock: async () => outOfStock,
        })
    );

    const result = await useCase.execute({ ...WINDOW, limit: 10, lowStockThreshold: 5 });

    assert.deepEqual(result.best, best);
    assert.deepEqual(result.worst, worst);
    assert.deepEqual(result.categories, categories);
    assert.deepEqual(result.lowStock, lowStock);
    assert.deepEqual(result.outOfStock, outOfStock);
});

test('products use case forwards limit and lowStockThreshold', async () => {
    const seen = {};
    const useCase = new GetProductsUseCase(
        repo({
            getProductSales: async (_f, _t, { limit, order }) => {
                seen[order] = limit;
                return [];
            },
            getLowStock: async (threshold) => {
                seen.threshold = threshold;
                return [];
            },
        })
    );

    await useCase.execute({ ...WINDOW, limit: 15, lowStockThreshold: 8 });
    assert.equal(seen.desc, 15);
    assert.equal(seen.asc, 15);
    assert.equal(seen.threshold, 8);
});

test('products use case propagates repository errors', async () => {
    const useCase = new GetProductsUseCase(
        repo({
            getProductSales: async () => { throw new Error('db down'); },
        })
    );
    await assert.rejects(
        () => useCase.execute({ ...WINDOW, limit: 10, lowStockThreshold: 5 }),
        /db down/
    );
});