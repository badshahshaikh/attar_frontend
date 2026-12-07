import test from 'node:test';
import assert from 'node:assert/strict';

import { runWithConcurrency } from '../../../src/shared/concurrency/run-with-concurrency.js';

test('runs tasks with at most the configured concurrency and preserves order', async () => {
    let active = 0;
    let maxActive = 0;
    const seen = [];

    const makeTask = (id) => async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        seen.push(id);
        await new Promise((resolve) => setTimeout(resolve, 5));
        active -= 1;
        return id * 10;
    };

    const results = await runWithConcurrency([1, 2, 3, 4, 5].map(makeTask), 2);

    assert.deepEqual(results, [10, 20, 30, 40, 50]);
    assert.equal(maxActive, 2, 'no more than two tasks may run at once');
    assert.equal(seen.length, 5);
});

test('returns an empty array for no tasks', async () => {
    assert.deepEqual(await runWithConcurrency([], 2), []);
});

test('propagates task errors', async () => {
    await assert.rejects(
        () => runWithConcurrency([
            async () => 'ok',
            async () => { throw new Error('nope'); },
        ], 2),
        /nope/
    );
});
