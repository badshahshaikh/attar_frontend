/**
 * Ensure every 503 response advertises Retry-After: 2. Controllers often send
 * their own responses, so a global response-status hook is more reliable than
 * relying only on the final error handler.
 */
function retryAfterForUnavailable(req, res, next) {
    const originalStatus = res.status.bind(res);

    res.status = function status(code) {
        originalStatus(code);
        if (code === 503) {
            res.set('Retry-After', '2');
        }
        return res;
    };

    next();
}

export { retryAfterForUnavailable };
