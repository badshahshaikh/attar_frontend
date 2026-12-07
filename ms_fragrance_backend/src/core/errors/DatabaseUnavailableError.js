import AppError from './AppError.js';

const DATABASE_UNAVAILABLE_MESSAGE = 'Service temporarily busy, please retry';

/**
 * A temporary database/pooler outage. Controllers may render it directly; the
 * global error handler also maps it to 503 + Retry-After. The underlying error
 * is kept as `cause` for logs only and is never sent to clients.
 */
class DatabaseUnavailableError extends AppError {
    constructor(cause) {
        super(DATABASE_UNAVAILABLE_MESSAGE, 503, 'DATABASE_UNAVAILABLE');
        this.retryAfter = 2;
        this.cause = cause;
    }
}

export {
    DATABASE_UNAVAILABLE_MESSAGE,
    DatabaseUnavailableError,
};
export default DatabaseUnavailableError;
