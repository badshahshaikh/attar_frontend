import test from 'node:test';
import assert from 'node:assert/strict';

// P0-03 (docs/MULTITENANT_P0_PLAN.md): withTenant must set the transaction-local
// app.store_id GUC (set_config(..., true)) as the FIRST statement inside the
// transaction, before handing the client to the callback. On the Supabase
// transaction pooler a session-level SET would leak to the next tenant.
const { createWithTenant } = await import('../../../src/shared/database/tenant-query.js');

function fakeTransaction(calls) {
    return async (callback) => {
        calls.push(['BEGIN']);
        const client = {
            async query(text, values) {
                calls.push(['QUERY', text, values]);
                return { rows: [] };
            },
        };
        try {
            const result = await callback(client);
            calls.push(['COMMIT']);
            return result;
        } catch (err) {
            calls.push(['ROLLBACK']);
            throw err;
        }
    };
}

test('withTenant runs set_config(app.store_id, id, true) first inside the transaction', async () => {
    const calls = [];
    const withTenant = createWithTenant({ withTransaction: fakeTransaction(calls) });

    const result = await withTenant(1, async (client) => {
        assert.ok(client, 'callback receives the transaction client');
        return 'done';
    });

    assert.equal(result, 'done');
    assert.deepEqual(calls[0], ['BEGIN']);
    const [, text, values] = calls[1];
    assert.match(text, /set_config\('app\.store_id',\s*\$1,\s*true\)/);
    assert.deepEqual(values, ['1']);
    assert.deepEqual(calls.at(-1), ['COMMIT']);
});

test('withTenant clears the GUC by ending the transaction (rollback on error)', async () => {
    const calls = [];
    const withTenant = createWithTenant({ withTransaction: fakeTransaction(calls) });

    await assert.rejects(
        withTenant(2, async () => { throw new Error('boom'); }),
        /boom/
    );
    assert.deepEqual(calls.at(-1), ['ROLLBACK']);
});

test('withTenant rejects invalid store ids before opening a transaction', async () => {
    const calls = [];
    const withTenant = createWithTenant({ withTransaction: fakeTransaction(calls) });

    for (const bad of [0, -1, 1.5, 'x', null, undefined, NaN]) {
        await assert.rejects(withTenant(bad, async () => {}), /positive (integer|store id)/i);
    }
    assert.deepEqual(calls, []);
});
