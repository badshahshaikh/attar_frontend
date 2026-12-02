import test from 'node:test';
import assert from 'node:assert/strict';

import GetRevenueUseCase from '../../../src/modules/analytics/application/use-cases/GetRevenueUseCase.js';

// 3 IST days: 1, 2, 3 Nov 2026.
const FROM = new Date('2026-10-31T18:30:00.000Z'); // 1 Nov IST 00:00
const TO = new Date('2026-11-03T18:30:00.000Z'); // 4 Nov IST 00:00

function repo(rows) {
    return { getRevenueDaily: async () => rows };
}

test('daily series fills missing days with zeros', async () => {
    const useCase = new GetRevenueUseCase(
        repo([
            { day: '2026-11-01', revenue: 100, orders: 1 },
            { day: '2026-11-03', revenue: 300, orders: 3 },
        ])
    );

    const result = await useCase.execute({ from: FROM, to: TO, granularity: 'day' });

    assert.equal(result.granularity, 'day');
    assert.deepEqual(result.points, [
        { date: '2026-11-01', revenue: 100, orders: 1 },
        { date: '2026-11-02', revenue: 0, orders: 0 },
        { date: '2026-11-03', revenue: 300, orders: 3 },
    ]);
});

test('month granularity aggregates all days into one bucket', async () => {
    const useCase = new GetRevenueUseCase(
        repo([
            { day: '2026-11-01', revenue: 100, orders: 1 },
            { day: '2026-11-02', revenue: 50, orders: 1 },
            { day: '2026-11-03', revenue: 300, orders: 3 },
        ])
    );

    const result = await useCase.execute({ from: FROM, to: TO, granularity: 'month' });

    assert.deepEqual(result.points, [{ date: '2026-11-01', revenue: 450, orders: 5 }]);
});

test('granularity is auto-picked when omitted', async () => {
    const useCase = new GetRevenueUseCase(repo([]));
    const result = await useCase.execute({ from: FROM, to: TO });
    assert.equal(result.granularity, 'day', 'a 3-day window auto-selects day');
});

test('empty window still returns zero-filled points', async () => {
    const useCase = new GetRevenueUseCase(repo([]));
    const result = await useCase.execute({ from: FROM, to: TO, granularity: 'day' });
    assert.equal(result.points.length, 3);
    assert.ok(result.points.every((p) => p.revenue === 0 && p.orders === 0));
});