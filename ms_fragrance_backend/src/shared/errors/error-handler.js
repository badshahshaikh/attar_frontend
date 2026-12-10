import { logger } from '../logging/logger.js';
import { DATABASE_UNAVAILABLE_MESSAGE } from '../../core/errors/DatabaseUnavailableError.js';

const CORS_REJECTED_WINDOW_MS = 10 * 60 * 1000;
const lastCorsRejectedAtByOrigin = new Map();

function logCorsRejected(origin, method, path) {
    const key = origin || '<unknown>';
    const now = Date.now();
    const last = lastCorsRejectedAtByOrigin.get(key);
    if (last !== undefined && now - last < CORS_REJECTED_WINDOW_MS) return false;

    lastCorsRejectedAtByOrigin.set(key, now);
    if (lastCorsRejectedAtByOrigin.size > 1000) {
        for (const [loggedOrigin, loggedAt] of lastCorsRejectedAtByOrigin) {
            if (now - loggedAt >= CORS_REJECTED_WINDOW_MS) lastCorsRejectedAtByOrigin.delete(loggedOrigin);
        }
    }
    logger.warn('[CORS_REJECTED]', { origin: key, method: method || null, path: path || null });
    return true;
}

function resetCorsRejectedLog() {
    lastCorsRejectedAtByOrigin.clear();
}

function requestPath(req) {
    const url = req.originalUrl || req.url || '';
    return String(url).split('?')[0] || null;
}

function errorHandler(error, req, res, next) { // eslint-disable-line no-unused-vars
    if (error instanceof Error && (error.code === 'LIMIT_FILE_SIZE' || error.message === 'Only image files are allowed')) {
        return res.status(400).json({ error: error.code === 'LIMIT_FILE_SIZE' ? 'Image must be 5 MB or smaller' : error.message });
    }

    if (error?.code === 'CORS_ORIGIN_NOT_ALLOWED') {
        logCorsRejected(error.origin || req.headers?.origin || '', req.method, requestPath(req));
        return res.status(403).json({ error: 'Origin is not allowed by CORS' });
    }

    if (error?.code === 'DATABASE_UNAVAILABLE') {
        logger.warn('[DATABASE_UNAVAILABLE]', {
            method: req.method,
            path: req.originalUrl,
            causeCode: error.cause?.code || null,
        });
        return res.status(503).json({ error: DATABASE_UNAVAILABLE_MESSAGE });
    }

    logger.error('[UNHANDLED_ERROR]', {
        method: req.method,
        path: req.originalUrl,
        errorCode: error.code || null,
        errorMessage: error.message,
        stack: error.stack || null,
    });
    return res.status(500).json({ error: 'Internal server error' });
}

export { errorHandler, logCorsRejected, resetCorsRejectedLog };
