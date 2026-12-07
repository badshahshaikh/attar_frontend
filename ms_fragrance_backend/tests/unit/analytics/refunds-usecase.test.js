import test from 'node:test';
import assert from 'node:assert/strict';

import GetRefundsUseCase from '../../../src/modules/analytics/application/use-cases/GetRefundsUseCase.js';

const WINDOW = {
    from: new Date('2026-11-01T00:00:00.000Z'),
    to: new Date('2026-11-08T00:00:00.000Z'),
};

test('refunds use case returns total and count', async () => {
    const useCase = new GetRefundsUseCase({
        getRefunds: async () => ({ total: 1500, count: 2 }),
    });

    const result = await useCase.execute(WINDOW);
    assert.deepEqual(result, { total: 1500, count: 2 });
});

test('refunds use case propagates repository errors', async () => {
    const useCase = new GetRefundsUseCase({
        getRefunds: async () => { throw new Error('db down'); },
    });

    await assert.rejects(() => useCase.execute(WINDOW), /db down/);
});