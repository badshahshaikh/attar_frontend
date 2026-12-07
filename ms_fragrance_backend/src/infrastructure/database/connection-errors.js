/**
 * Detect PostgreSQL/pooler errors that are safe to retry once and should be
 * surfaced to clients as a temporary 503. SQL errors (validation, constraints,
 * missing tables) are intentionally excluded.
 */

const TEMPORARY_DATABASE_ERROR_CODES = new Set([
    // SQLSTATE class 08 — connection exception
    '08000',
    '08001',
    '08003',
    '08004',
    '08006',
    '08007',
    '08P01',
    // Server shutdown / too many connections / cannot connect now
    '53300',
    '57P01',
    '57P02',
    '57P03',
    // Node socket/DNS errors
    'ECONNREFUSED',
    'ECONNRESET',
    'ETIMEDOUT',
    'ENOTFOUND',
    'EHOSTUNREACH',
    'ENETUNREACH',
    'EPIPE',
    'EAI_AGAIN',
]);

const TEMPORARY_MESSAGE_PATTERNS = [
    /max clients reached/i,
    /too many clients/i,
    /remaining connection slots are reserved/i,
    /connection terminated/i,
    /connection timeout/i,
    /timeout expired/i,
    /timeout exceeded when trying to connect/i,
    /client has encountered a connection error/i,
    /server closed the connection unexpectedly/i,
];

function isTemporaryDatabaseError(error) {
    if (!error) return false;

    const code = String(error.code || '').toUpperCase();
    if (TEMPORARY_DATABASE_ERROR_CODES.has(code)) return true;

    const message = String(error.message || '');
    return TEMPORARY_MESSAGE_PATTERNS.some((pattern) => pattern.test(message));
}

export {
    TEMPORARY_DATABASE_ERROR_CODES,
    isTemporaryDatabaseError,
};
