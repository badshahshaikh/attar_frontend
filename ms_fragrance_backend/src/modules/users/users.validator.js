import ValidationError from '../../core/errors/ValidationError.js';
import { requireText } from '../../core/validation/validation.helpers.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_PATTERN = /^[6-9]\d{9}$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_FULL_NAME_LENGTH = 120;

function requireEmail(value) {
    const email = requireText(value, 'Email').toLowerCase().trim();

    if (!EMAIL_PATTERN.test(email)) {
        throw new ValidationError('Enter a valid email address');
    }

    return email;
}

function requirePhone(value) {
    const digits = String(requireText(value, 'Phone number')).replace(/\D/g, '');

    const national = digits.length === 12 && digits.startsWith('91')
        ? digits.slice(2)
        : digits;

    if (!PHONE_PATTERN.test(national)) {
        throw new ValidationError('Enter a valid 10-digit phone number');
    }

    return national;
}

function requirePasswordOptional(value) {
    if (!value || value === '') return null;

    const password = requireText(value, 'Password');

    if (password.length < MIN_PASSWORD_LENGTH) {
        throw new ValidationError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
    }

    if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
        throw new ValidationError('Password must contain at least one letter and one number');
    }

    return password;
}

function requireFullName(value) {
    const fullName = requireText(value, 'Full name').trim();

    if (fullName.length > MAX_FULL_NAME_LENGTH) {
        throw new ValidationError('Full name is too long');
    }

    return fullName;
}

export function validateCreateCustomer(body) {
    const fullName = requireFullName(body.fullName);
    const email = requireEmail(body.email);
    const phone = requirePhone(body.phone);
    const password = requirePasswordOptional(body.password);

    if (body.confirmPassword !== undefined && body.confirmPassword !== body.password) {
        throw new ValidationError('Passwords do not match');
    }

    return { fullName, email, phone, password };
}

export function validateCustomerListQuery(query) {
    const page = Math.max(1, parseInt(query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(query.limit) || 50));
    const search = typeof query.search === 'string' ? query.search.trim() : '';

    return { page, limit, search };
}
