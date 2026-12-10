import ValidationError from '../../core/errors/ValidationError.js';
import { requireText } from '../../core/validation/validation.helpers.js';
import { normalizePhone } from '../../shared/phone.js';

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

function optionalEmail(value) {
    if (value === undefined || value === null || String(value).trim() === '') return null;
    return requireEmail(value);
}

function requirePhone(value) {
    const national = normalizePhone(requireText(value, 'Phone number'));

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

function optionalText(value, label, maxLength) {
    const text = value === undefined || value === null ? '' : String(value).trim();
    if (text.length > maxLength) throw new ValidationError(`${label} is too long`);
    return text || null;
}

function validateAddress(value, label) {
    if (!value || typeof value !== 'object') return null;
    const address = {
        fullName: optionalText(value.fullName, `${label} name`, MAX_FULL_NAME_LENGTH),
        phone: value.phone ? requirePhone(value.phone) : null,
        line1: optionalText(value.line1, `${label} address`, 240),
        line2: optionalText(value.line2, `${label} address`, 240),
        city: optionalText(value.city, `${label} city`, 100),
        state: optionalText(value.state, `${label} state`, 100),
        postalCode: optionalText(value.postalCode, `${label} postal code`, 10),
        country: optionalText(value.country, `${label} country`, 50) || 'India'
    };
    const hasAddress = Object.entries(address).some(([key, field]) => key !== 'country' && Boolean(field));
    if (!hasAddress) return null;
    if (!address.line1 || !address.city || !address.state || !address.postalCode) {
        throw new ValidationError(`${label} address requires street, city, state and postal code`);
    }
    return address;
}

function validateCustomerFields(body, { creating = false } = {}) {
    const fullName = requireFullName(body.fullName);
    const email = optionalEmail(body.email);
    const phone = requirePhone(body.phone);
    const alternatePhone = body.alternatePhone ? requirePhone(body.alternatePhone) : null;
    const notes = optionalText(body.notes, 'Customer notes', 2000);
    const status = body.status || 'active';
    if (!['active', 'inactive'].includes(status)) {
        throw new ValidationError('Customer status must be active or inactive');
    }

    const customer = {
        fullName,
        email,
        phone,
        alternatePhone,
        notes,
        status,
        ...(creating ? { password: requirePasswordOptional(body.password) } : {})
    };

    // On create both keys are kept (null when absent) so the repository sees an
    // explicit "no address". On update only the keys the caller actually sent
    // are forwarded: leaving an address out keeps the stored one, while sending
    // null/empty clears it.
    if (creating || Object.hasOwn(body, 'billingAddress')) {
        customer.billingAddress = validateAddress(body.billingAddress, 'Billing');
    }
    if (creating || Object.hasOwn(body, 'shippingAddress')) {
        customer.shippingAddress = validateAddress(body.shippingAddress, 'Shipping');
    }

    return customer;
}

export function validateCreateCustomer(body) {
    const customer = validateCustomerFields(body, { creating: true });
    if (body.confirmPassword !== undefined && body.password && body.confirmPassword !== body.password) {
        throw new ValidationError('Passwords do not match');
    }
    return customer;
}

export function validateUpdateCustomer(body) {
    return validateCustomerFields(body);
}

export function validateCustomerListQuery(query) {
    const page = Math.max(1, parseInt(query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(query.limit) || 50));
    const search = typeof query.search === 'string' ? query.search.trim() : '';
    const status = ['active', 'inactive'].includes(query.status) ? query.status : '';
    const sortBy = query.sortBy === 'name' ? 'name' : 'createdAt';
    const sortDirection = query.sortDirection === 'asc' ? 'asc' : 'desc';

    return { page, limit, search, status, sortBy, sortDirection };
}

export function validateCustomerOrdersQuery(query) {
    const page = Math.max(1, parseInt(query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(query.limit) || 50));
    return { page, limit };
}
