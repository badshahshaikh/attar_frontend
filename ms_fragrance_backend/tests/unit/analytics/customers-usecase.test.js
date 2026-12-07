import test from 'node:test';
import assert from 'node:assert/strict';

import GetCustomersUseCase from '../../../src/modules/analytics/application/use-cases/GetCustomersUseCase.js';

// 3 IST days: 1, 2, 3 Nov 2026.
const FROM = new Date('2026-10-31T18:30:00.000Z');
const TO = new Date('2026-11-03T18:30:00.000Z');

function repo(overrides = {}) {
    return {
        getNewCustomers: async () => 7,
        getCustomerBuyerStats: async () => ({ buyers: 10, firstTimeBuyers: 6, repeatBuyers: 4 }),
        getNewCustomersDaily: async () => [
            { day: '2026-11-01', new: 3 },
            { day: '2026-11-03', new: 4 },
        ],
        getTopCustomers: async () => [
            { customerId: 12, name: 'Asha', orders: 5, revenue: 15000 },
        ],
        ...overrides,
    };
}

test('customers use case returns new, buyer split, growth and top', async () => {
    const useCase = new GetCustomersUseCase(repo());
    const result = await useCase.execute({ from: FROM, to: TO, granularity: 'day', limit: 10 });

    assert.equal(result.new, 7);
    assert.equal(result.firstTimeBuyers, 6);
    assert.equal(result.repeatBuyers, 4);
    assert.deepEqual(result.growth, [
        { date: '2026-11-01', new: 3 },
        { date: '2026-11-02', new: 0 },
        { date: '2026-11-03', new: 4 },
    ]);
    assert.deepEqual(result.top, [{ customerId: 12, name: 'Asha', orders: 5, revenue: 15000 }]);
});

test('customers use case forwards the limit to the repository', async () => {
    let seenLimit;
    const useCase = new GetCustomersUseCase(
        repo({ getTopCustomers: async (_f, _t, limit) => { seenLimit = limit; return []; } })
    );
    await useCase.execute({ from: FROM, to: TO, granularity: 'day', limit: 25 });
    assert.equal(seenLimit, 25);
});

test('customers growth auto-picks granularity when omitted', async () => {
    const useCase = new GetCustomersUseCase(repo());
    const result = await useCase.execute({ from: FROM, to: TO, limit: 10 });
    assert.equal(result.growth.length, 3, 'a 3-day window auto-selects day buckets');
});

test('customers comparison aligns previous registration buckets with the current period', async () => {
    const calls = [];
    const useCase = new GetCustomersUseCase({
        getNewCustomers: async () => 3,
        getCustomerBuyerStats: async () => ({ firstTimeBuyers: 2, repeatBuyers: 1 }),
        getNewCustomersDaily: async (from) => {
            calls.push(from);
            return from.getTime() === FROM.getTime()
                ? [{ day: '2026-11-01', new: 3 }]
                : [{ day: '2026-10-29', new: 2 }];
        },
        getTopCustomers: async () => [],
    });

    const result = await useCase.execute({
        from: FROM,
        to: TO,
        previousFrom: new Date('2026-10-28T18:30:00.000Z'),
        previousTo: FROM,
        granularity: 'day',
        limit: 10,
        compare: true,
    });

    assert.equal(calls.length, 2);
    assert.equal(result.growth[0].new, 3);
    assert.equal(result.previousGrowth[0].new, 2);
});

test('customers use case propagates repository errors', async () => {
    const useCase = new GetCustomersUseCase(
        repo({
            getNewCustomers: async () => { throw new Error('db down'); },
        })
    );
    await assert.rejects(() => useCase.execute({ from: FROM, to: TO, limit: 10 }), /db down/);
});