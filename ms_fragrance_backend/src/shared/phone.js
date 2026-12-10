/**
 * Canonical phone comparison helper for customer records.
 *
 * The `users.phone` column keeps the value the admin/validator stored; this
 * helper is only used to compare two numbers. It removes every non-digit and
 * compares the last 10 digits, so all of these match:
 *
 *   +91 98765 43210, 91 98765 43210, 098765 43210, 9876543210, 98765-43210
 *
 * Returning the last 10 digits also drops a leading `91` country code or `0`
 * trunk prefix whenever the input is longer than a national 10-digit number.
 */
export function normalizePhone(value) {
    const digits = String(value ?? '').replace(/\D/g, '');
    if (!digits) return '';
    return digits.length > 10 ? digits.slice(-10) : digits;
}

export default normalizePhone;
