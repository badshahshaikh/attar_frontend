import AppError from '../../core/errors/AppError.js';

const EMAIL_MESSAGE = 'A customer with this email already exists';
const PHONE_MESSAGE = 'A customer with this phone number already exists';

/**
 * Maps a PostgreSQL unique-violation (23505) on the customer table to the same
 * 409 AppError the code-level duplicate checks throw. Both the human-readable
 * `detail` ("Key (email)=...") and the index/constraint name are inspected via
 * substring, so the legacy `users_phone_normalized_uniq` /
 * `users_email_lower_uniq` indexes and their migration-012 composite
 * replacements (`users_store_phone_uniq`, `users_store_email_lower_uniq`,
 * whose details read "Key (store_id, ...)") are all recognised.
 *
 * Returns null when the error is not a 23505 or the offending field cannot be
 * identified, letting the caller rethrow the original error.
 */
export function mapCustomerUniqueViolation(error) {
    if (!error || error.code !== '23505') return null;

    const haystack = `${error.detail || ''} ${error.constraint || ''}`.toLowerCase();

    if (haystack.includes('email')) {
        return new AppError(EMAIL_MESSAGE, 409, 'EMAIL_TAKEN');
    }
    if (haystack.includes('phone')) {
        return new AppError(PHONE_MESSAGE, 409, 'PHONE_TAKEN');
    }
    return null;
}

export { EMAIL_MESSAGE as CUSTOMER_EMAIL_TAKEN_MESSAGE, PHONE_MESSAGE as CUSTOMER_PHONE_TAKEN_MESSAGE };
