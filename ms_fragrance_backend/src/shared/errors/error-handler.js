import { logger } from '../logging/logger.js';
import { DATABASE_UNAVAILABLE_MESSAGE } from '../../core/errors/DatabaseUnavailableError.js';

function errorHandler(error, req, res, next) { // eslint-disable-line no-unused-vars
    if (error instanceof Error && (error.code === 'LIMIT_FILE_SIZE' || error.message === 'Only image files are allowed')) {
        return res.status(400).json({ error: error.code === 'LIMIT_FILE_SIZE' ? 'Image must be 5 MB or smaller' : error.message });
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

export { errorHandler };
