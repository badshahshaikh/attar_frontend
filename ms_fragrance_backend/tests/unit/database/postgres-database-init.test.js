import test from 'node:test';
import assert from 'node:assert/strict';
import { createPostgresDatabase } from '../../../src/infrastructure/database/postgres-database.js';

function createFakePool({ failHealthCheck = false } = {}) {
    const calls = [];
    return {
        calls,
        async query(text, values) {
            calls.push({ text, values });
            if (failHealthCheck && text === 'SELECT 1') {
                const error = new Error('connection refused');
                error.code = 'ECONNREFUSED';
                throw error;
            }
            return { rows: [{ ok: 1 }] };
        },
        async connect() {
            const clientCalls = [];
            return {
                calls: clientCalls,
                async query(text) {
                    clientCalls.push(text);
                    return { rows: [] };
                },
                release() { },
            };
        },
        async end() {
            calls.push({ text: 'END' });
        },
    };
}

function countHealthChecks(pool) {
    return pool.calls.filter(call => call.text === 'SELECT 1').length;
}

test('initializes once and reuses the warm pool for repeated queries', async () => {
    const pool = createFakePool();
    const database = createPostgresDatabase(pool);

    await database.query('SELECT COUNT(*) FROM products');
    await database.query('SELECT * FROM products LIMIT 1');
    await database.query('SELECT * FROM products LIMIT 1 OFFSET 1');

    assert.equal(countHealthChecks(pool), 1, 'expected a single SELECT 1 health check');
    assert.equal(pool.calls.length, 4, 'expected 1 health check plus 3 business queries');
});

test('concurrent queries share one initialization instead of racing', async () => {
    const pool = createFakePool();
    const database = createPostgresDatabase(pool);

    await Promise.all([
        database.query('SELECT 1-count'),
        database.query('SELECT 2-count'),
        database.query('SELECT 3-count'),
        database.withTransaction(async () => 'ok'),
    ]);

    assert.equal(countHealthChecks(pool), 1, 'concurrent callers must share one health check');
});

test('a transiently failed health check is retried and then reused', async () => {
    let attempts = 0;
    const flakyPool = createFakePool();
    const originalQuery = flakyPool.query.bind(flakyPool);
    flakyPool.query = async (text, values) => {
        if (text === 'SELECT 1') {
            attempts += 1;
            if (attempts === 1) {
                const error = new Error('connection refused');
                error.code = 'ECONNREFUSED';
                throw error;
            }
        }
        return originalQuery(text, values);
    };
    const database = createPostgresDatabase(flakyPool, { retryDelayMs: 0 });

    const result = await database.query('SELECT * FROM products');
    await database.query('SELECT * FROM products');

    assert.deepEqual(result.rows, [{ ok: 1 }]);
    assert.equal(attempts, 2, 'one retry performs a fresh health check; later queries reuse it');
});

test('withTransaction still opens, commits, and releases its client', async () => {
    const pool = createFakePool();
    const database = createPostgresDatabase(pool);

    const result = await database.withTransaction(async (client) => {
        await client.query('SELECT 1 FROM products');
        return 'committed';
    });

    assert.equal(result, 'committed');
    assert.equal(countHealthChecks(pool), 1);
});

test('closeDb resets initialization so the next query re-validates', async () => {
    const pool = createFakePool();
    const database = createPostgresDatabase(pool);

    await database.query('SELECT * FROM products');
    await database.closeDb();
    await database.query('SELECT * FROM products');

    assert.equal(countHealthChecks(pool), 2, 'shutdown must clear the warm flag');
});

test('retries a transient connection error once, then succeeds', async () => {
    const pool = createFakePool();
    const originalQuery = pool.query.bind(pool);
    let businessAttempts = 0;

    pool.query = async (text, values) => {
        if (text === 'SELECT * FROM products') {
            businessAttempts += 1;
            if (businessAttempts === 1) {
                const error = new Error('connection reset by peer');
                error.code = 'ECONNRESET';
                throw error;
            }
        }
        return originalQuery(text, values);
    };

    const database = createPostgresDatabase(pool, { retryDelayMs: 0 });
    const result = await database.query('SELECT * FROM products');

    assert.deepEqual(result.rows, [{ ok: 1 }]);
    assert.equal(businessAttempts, 2, 'transient error must be retried exactly once');
});

test('does not retry ordinary SQL errors', async () => {
    const pool = createFakePool();
    const originalQuery = pool.query.bind(pool);
    let businessAttempts = 0;
    const sqlError = new Error('duplicate key value violates unique constraint');
    sqlError.code = '23505';

    pool.query = async (text, values) => {
        if (text === 'INSERT INTO products DEFAULT VALUES') {
            businessAttempts += 1;
            throw sqlError;
        }
        return originalQuery(text, values);
    };

    const database = createPostgresDatabase(pool, { retryDelayMs: 0 });
    await assert.rejects(
        () => database.query('INSERT INTO products DEFAULT VALUES'),
        (error) => error === sqlError
    );
    assert.equal(businessAttempts, 1, 'only connection errors are retried');
});

test('maps persistent connection failures to a 503 database error', async () => {
    const pool = createFakePool();
    const originalQuery = pool.query.bind(pool);

    pool.query = async (text, values) => {
        if (text === 'SELECT * FROM products') {
            const error = new Error('max clients reached in session mode - max clients are limited to pool_size: 15');
            throw error;
        }
        return originalQuery(text, values);
    };

    const database = createPostgresDatabase(pool, { retryDelayMs: 0 });

    await assert.rejects(
        () => database.query('SELECT * FROM products'),
        (error) => {
            assert.equal(error.statusCode, 503);
            assert.equal(error.code, 'DATABASE_UNAVAILABLE');
            assert.equal(error.message, 'Service temporarily busy, please retry');
            assert.ok(error.cause, 'original error retained for logs only');
            return true;
        }
    );
});

test('withTransaction releases its client when the callback throws', async () => {
    const pool = createFakePool();
    let releases = 0;
    const client = {
        async query(text) {
            if (text === 'SELECT * FROM products') throw new Error('callback failed');
            return { rows: [] };
        },
        release() {
            releases += 1;
        },
    };
    pool.connect = async () => client;

    const database = createPostgresDatabase(pool, { retryDelayMs: 0 });

    await assert.rejects(
        () => database.withTransaction((transactionClient) => transactionClient.query('SELECT * FROM products')),
        /callback failed/
    );
    assert.equal(releases, 1, 'client must be released in finally');
});
