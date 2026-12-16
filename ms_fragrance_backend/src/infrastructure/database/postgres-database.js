import { Pool } from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../../config/env.js';
import { logger } from '../../shared/logging/logger.js';
import { DatabaseUnavailableError } from '../../core/errors/DatabaseUnavailableError.js';
import { isTemporaryDatabaseError } from './connection-errors.js';
import { getCurrentStoreId } from '../../shared/database/tenant-context.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

if (!config.database.url) {
    throw new Error('DATABASE_URL is required');
}

function connectionStringWithoutSslParameters(databaseUrl) {
    const connectionUrl = new URL(databaseUrl);

    const conflictingParameters = new Set([
        'sslmode',
        'ssl',
        'require',
        'verify-full',
        'sslcert',
        'sslkey',
        'sslrootcert',
        'sslpassword',
    ]);

    for (const parameter of [...connectionUrl.searchParams.keys()]) {
        if (conflictingParameters.has(parameter.toLowerCase())) {
            connectionUrl.searchParams.delete(parameter);
        }
    }

    return connectionUrl.toString();
}

function poolerModeFor(databaseUrl) {
    try {
        // Supabase transaction pooler uses port 6543; session pooler uses 5432.
        return new URL(databaseUrl).port === '6543' ? 'transaction' : 'session';
    } catch {
        return 'unknown';
    }
}

function poolStats(poolInstance) {
    return {
        max: poolInstance.options?.max ?? null,
        total: poolInstance.totalCount ?? null,
        idle: poolInstance.idleCount ?? null,
        waiting: poolInstance.waitingCount ?? null,
    };
}

function logSlowQuery(startedAt, poolInstance) {
    const durationMs = Date.now() - startedAt;
    if (durationMs <= 1000) return;

    logger.warn('[DB_SLOW_QUERY]', {
        durationMs,
        pool: poolStats(poolInstance),
    });
}

function defaultRetryDelayMs() {
    return 200 + Math.floor(Math.random() * 201);
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

// One Pool per Node process / serverless instance. Reused across invocations
// while the instance stays warm.
const pool = new Pool({
    connectionString: connectionStringWithoutSslParameters(
        config.database.url
    ),
    ssl: config.database.ssl,
    max: config.database.max,
    idleTimeoutMillis: config.database.idleTimeoutMillis,
    connectionTimeoutMillis: config.database.connectionTimeoutMillis,
    allowExitOnIdle: config.database.allowExitOnIdle,
    keepAlive: true,
    // No query is given a `name`, so pg uses unnamed prepared statements.
    // That is required when DATABASE_URL points at a transaction pooler
    // (Supabase port 6543), where session-level named statements are unsafe.
});

pool.on('error', (error) => {
    logger.error('[PG_POOL_ERROR]', {
        message: error.message,
        code: error.code,
    });
});

// MT3-12: the msf_app pool is created (lazily connecting) only when the RLS
// path is active, with the same DB_POOL_MAX budget. The app's default
// database below then uses this pool exclusively; the owner pool stays idle
// (pg Pool connects on first query), so active connections never exceed
// DB_POOL_MAX. Scripts importing this module keep using the owner exports.
const appPool = config.tenant.rlsActive ? new Pool({
    connectionString: connectionStringWithoutSslParameters(config.database.appUrl),
    ssl: config.database.ssl,
    max: config.database.max,
    idleTimeoutMillis: config.database.idleTimeoutMillis,
    connectionTimeoutMillis: config.database.connectionTimeoutMillis,
    allowExitOnIdle: config.database.allowExitOnIdle,
    keepAlive: true,
}) : null;
if (appPool) {
    appPool.on('error', (error) => {
        logger.error('[PG_POOL_ERROR]', { message: error.message, code: error.code });
    });
}

logger.info('[database] pool configured', {
    environment: config.environment,
    sslEnabled: Boolean(config.database.ssl),
    poolerMode: poolerModeFor(config.database.url),
    ...poolStats(pool),
});

function createPostgresDatabase(poolInstance, options = {}) {
    let initializationPromise = null;

    const retryDelayMs = options.retryDelayMs === undefined
        ? defaultRetryDelayMs
        : () => Math.max(0, Number(options.retryDelayMs) || 0);
    // MT3-12: only the default (app) database enables this; flag-off pools
    // never wrap queries or set the GUC (byte-identical behaviour).
    const tenantActive = options.tenantActive === true;
    const getStoreId = typeof options.getStoreId === 'function' ? options.getStoreId : getCurrentStoreId;

    function asDatabaseError(error) {
        return isTemporaryDatabaseError(error)
            ? new DatabaseUnavailableError(error)
            : error;
    }

    async function initializeDatabase() {
        if (initializationPromise) {
            return initializationPromise;
        }

        initializationPromise = (async () => {
            try {
                await poolInstance.query('SELECT 1');

                logger.info('[database] connection established');

                return poolInstance;
            } catch (error) {
                initializationPromise = null;

                logger.error('[database] connection failed', {
                    message: error.message,
                    code: error.code,
                });

                throw error;
            }
        })();

        return initializationPromise;
    }

    async function query(text, values) {
        let attempt = 0;

        while (true) {
            const startedAt = Date.now();

            try {
                const database = await initializeDatabase();

                if (tenantActive) {
                    // Fail-closed RLS (013): every query runs in its own
                    // transaction with the ALS store set transaction-locally.
                    // Safe on the :6543 transaction pooler (connection pinned
                    // per transaction); a session SET would leak tenants.
                    return await withTransaction(async (client) => client.query(text, values));
                }

                return await database.query(text, values);
            } catch (error) {
                if (isTemporaryDatabaseError(error) && attempt === 0) {
                    attempt += 1;
                    const delayMs = retryDelayMs();

                    logger.warn('[DB_QUERY_RETRY]', {
                        code: error.code || null,
                        delayMs,
                    });

                    await sleep(delayMs);
                    continue;
                }

                if (isTemporaryDatabaseError(error)) {
                    logger.error('[DB_UNAVAILABLE]', {
                        code: error.code || null,
                    });
                    throw new DatabaseUnavailableError(error);
                }

                throw error;
            } finally {
                logSlowQuery(startedAt, poolInstance);
            }
        }
    }

    async function withTransaction(callback) {
        let client;

        try {
            const database = await initializeDatabase();
            client = await database.connect();
        } catch (error) {
            throw asDatabaseError(error);
        }

        try {
            await client.query('BEGIN');

            if (tenantActive) {
                const storeId = getStoreId();
                if (Number.isInteger(Number(storeId)) && Number(storeId) > 0) {
                    await client.query("SELECT set_config('app.store_id', $1, true)", [String(storeId)]);
                }
            }

            const result = await callback(client);

            await client.query('COMMIT');

            return result;
        } catch (error) {
            try {
                await client.query('ROLLBACK');
            } catch (rollbackError) {
                logger.warn('[DB_ROLLBACK_FAILED]', {
                    code: rollbackError.code || null,
                });
            }

            throw asDatabaseError(error);
        } finally {
            // Always return the client to the pool, including on callback,
            // COMMIT and ROLLBACK failures.
            client.release();
        }
    }

    async function closeDb() {
        initializationPromise = null;
        await poolInstance.end();
    }

    return {
        initializeDatabase,
        query,
        withTransaction,
        closeDb,
    };
}

const defaultDatabase = createPostgresDatabase(appPool || pool, {
    tenantActive: config.tenant.rlsActive,
});

const initializeDatabase = defaultDatabase.initializeDatabase;
const query = defaultDatabase.query;
const withTransaction = defaultDatabase.withTransaction;
const closeDb = defaultDatabase.closeDb;

export {
    createPostgresDatabase,
    initializeDatabase,
    query,
    withTransaction,
    closeDb,
};

export default {
    createPostgresDatabase,
    initializeDatabase,
    query,
    withTransaction,
    closeDb,
};
