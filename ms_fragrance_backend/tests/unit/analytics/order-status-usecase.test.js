import test from 'node:test';
import assert from 'node:assert/strict';

import GetOrderStatusUseCase from '../../../src/modules/analytics/application/use-cases/GetOrderStatusUseCase.js';

const WINDOW = {
    from: new Date('2026-11-01T00:00:00.000Z'),
    to: new Date('2026-11-08T00:00:00.000Z'),
};

test('order status use case returns the repository breakdown', async () => {
    const breakdown = [
        { status: 'cancelled', count: 3 },
        { status: 'delivered', count: 28 },
        { status: 'placed', count: 5 },
    ];
    const useCase = new GetOrderStatusUseCase({ getOrderStatusCounts: async () => breakdown });

    const result = await useCase.execute(WINDOW);
    assert.deepEqual(result.breakdown, breakdown);
});

test('order status use case propagates repository errors', async () => {
    const useCase = new GetOrderStatusUseCase({
        getOrderStatusCounts: async () => {
            throw new Error('db down');
        },
    });

    await assert.rejects(() => useCase.execute(WINDOW), /db down/);
});