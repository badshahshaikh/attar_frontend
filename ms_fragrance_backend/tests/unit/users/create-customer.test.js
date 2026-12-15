import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://user:password@localhost:5432/database';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

import CreateCustomerUseCase from '../../../src/modules/users/application/use-cases/CreateCustomerUseCase.js';
import {
    validateCreateCustomer,
    validateCustomerListQuery,
    validateUpdateCustomer
} from '../../../src/modules/users/users.validator.js';
import { createUsersController } from '../../../src/modules/users/users.controller.js';
import UpdateCustomerUseCase from '../../../src/modules/users/application/use-cases/UpdateCustomerUseCase.js';
import GetCustomerDetailsUseCase from '../../../src/modules/users/application/use-cases/GetCustomerDetailsUseCase.js';
import GetCustomerOrdersUseCase from '../../../src/modules/users/application/use-cases/GetCustomerOrdersUseCase.js';
import { createUserRepository } from '../../../src/modules/auth/user.repository.js';

function createMockRepo(overrides = {}) {
    return {
        findByEmail: async () => null,
        findByPhone: async () => null,
        createCustomer: async (payload) => ({
            id: 42,
            email: payload.email,
            full_name: payload.fullName,
            phone: payload.phone,
            role: 'customer',
            created_at: '2026-01-01T00:00:00Z',
            last_login_at: null,
            ...overrides.createCustomerResult
        }),
        ...overrides
    };
}

test('validateCreateCustomer accepts valid input', () => {
    const result = validateCreateCustomer({
        fullName: 'Aisha Khan',
        email: 'AISHA@EXAMPLE.COM',
        phone: '9876543210',
        password: 'password123'
    });
    assert.equal(result.fullName, 'Aisha Khan');
    assert.equal(result.email, 'aisha@example.com');
    assert.equal(result.phone, '9876543210');
    assert.equal(result.password, 'password123');
});

test('validateCreateCustomer allows an optional email and validates addresses and status', () => {
    const result = validateCreateCustomer({
        fullName: 'Aisha Khan',
        phone: '+91 98765 43210',
        status: 'inactive',
        billingAddress: {
            line1: '12 Market Road',
            city: 'Mumbai',
            state: 'Maharashtra',
            postalCode: '400001'
        }
    });

    assert.equal(result.email, null);
    assert.equal(result.status, 'inactive');
    assert.equal(result.billingAddress.city, 'Mumbai');
    assert.equal(result.shippingAddress, null);
});

test('customer address and status validation reject incomplete or invalid data', () => {
    assert.throws(() => validateUpdateCustomer({
        fullName: 'Aisha Khan',
        email: '',
        phone: '9876543210',
        status: 'pending',
        billingAddress: null
    }), /status must be active or inactive/);

    assert.throws(() => validateUpdateCustomer({
        fullName: 'Aisha Khan',
        email: '',
        phone: '9876543210',
        status: 'active',
        billingAddress: { line1: '12 Market Road' }
    }), /requires street, city, state and postal code/);

    assert.throws(() => validateUpdateCustomer({
        fullName: 'Aisha Khan',
        email: '',
        phone: '9876543210',
        status: 'active',
        billingAddress: {
            line1: '12 Market Road',
            city: 'Mumbai',
            state: 'Maharashtra',
            postalCode: '12345678901'
        }
    }), /postal code is too long/);
});

test('validateCreateCustomer trims and lowercases email', () => {
    const result = validateCreateCustomer({
        fullName: 'Test User',
        email: '  Test@Example.COM  ',
        phone: '9876543210',
        password: 'password123'
    });

    assert.equal(result.email, 'test@example.com');
});

test('validateCreateCustomer rejects invalid email', () => {
    assert.throws(
        () => validateCreateCustomer({
            fullName: 'Test User',
            email: 'not-an-email',
            phone: '9876543210',
            password: 'password123'
        }),
        /valid email/
    );
});

test('validateCreateCustomer rejects invalid phone', () => {
    assert.throws(
        () => validateCreateCustomer({
            fullName: 'Test User',
            email: 'test@example.com',
            phone: '123',
            password: 'password123'
        }),
        /valid 10-digit phone/
    );
});

test('validateCreateCustomer accepts phone with +91 prefix', () => {
    const result = validateCreateCustomer({
        fullName: 'Test User',
        email: 'test@example.com',
        phone: '+91 98765 43210',
        password: 'password123'
    });

    assert.equal(result.phone, '9876543210');
});

test('validateCreateCustomer rejects short password', () => {
    assert.throws(
        () => validateCreateCustomer({
            fullName: 'Test User',
            email: 'test@example.com',
            phone: '9876543210',
            password: 'short1'
        }),
        /at least 8 characters/
    );
});

test('validateCreateCustomer rejects password without letter or number', () => {
    assert.throws(
        () => validateCreateCustomer({
            fullName: 'Test User',
            email: 'test@example.com',
            phone: '9876543210',
            password: 'passwordonly'
        }),
        /at least one letter and one number/
    );

    assert.throws(
        () => validateCreateCustomer({
            fullName: 'Test User',
            email: 'test@example.com',
            phone: '9876543210',
            password: '12345678'
        }),
        /at least one letter and one number/
    );
});

test('validateCreateCustomer allows empty password when send invite later', () => {
    const result = validateCreateCustomer({
        fullName: 'Test User',
        email: 'test@example.com',
        phone: '9876543210',
        password: ''
    });

    assert.equal(result.password, null);
});

test('validateCreateCustomer rejects mismatched confirmPassword', () => {
    assert.throws(
        () => validateCreateCustomer({
            fullName: 'Test User',
            email: 'test@example.com',
            phone: '9876543210',
            password: 'password123',
            confirmPassword: 'different456'
        }),
        /Passwords do not match/
    );
});

test('validateCustomerListQuery defaults and clamps', () => {
    assert.deepEqual(validateCustomerListQuery({}), {
        page: 1, limit: 50, search: '', status: '', sortBy: 'createdAt', sortDirection: 'desc'
    });
    assert.deepEqual(validateCustomerListQuery({
        page: '0', limit: '200', search: '  test  ', status: 'inactive', sortBy: 'name', sortDirection: 'asc'
    }), {
        page: 1, limit: 100, search: 'test', status: 'inactive', sortBy: 'name', sortDirection: 'asc'
    });
});

test('user repository phone checks and searches handle formatted Indian phone numbers', async () => {
    const calls = [];
    const repository = createUserRepository({
        query: async (sql, values) => {
            calls.push({ sql, values });
            return { rows: sql.includes('COUNT(*)') ? [{ total: 0 }] : [] };
        }
    });

    await repository.findByPhone('+91 98765 43210');
    await repository.findAllCustomers({ search: '+91 98765 43210' });

    // P0-06: store_id (fallback 1 without tenant context) is now the first
    // param of findAllCustomers and the second param of findByPhone.
    assert.deepEqual(calls[0].values, ['9876543210', 1]);
    assert.match(calls[0].sql, /regexp_replace/i);
    assert.deepEqual(calls[1].values, [1, '%+91 98765 43210%', '%919876543210%', '%9876543210%']);
    assert.match(calls[1].sql, /regexp_replace/i);
    assert.deepEqual(calls[2].values, [1, '%+91 98765 43210%', '%919876543210%', '%9876543210%', 50, 0]);
});

test('CreateCustomerUseCase creates customer with hashed password', async () => {
    let inserted = null;
    const repo = createMockRepo({
        createCustomer: async (payload) => {
            inserted = payload;
            return {
                id: 7,
                email: payload.email,
                full_name: payload.fullName,
                phone: payload.phone,
                role: 'customer',
                created_at: '2026-01-01T00:00:00Z',
                last_login_at: null
            };
        }
    });

    const useCase = new CreateCustomerUseCase(repo);
    const customer = await useCase.execute({
        fullName: 'Aisha Khan',
        email: 'aisha@example.com',
        phone: '9876543210',
        password: 'password123'
    });

    assert.equal(customer.id, 7);
    assert.equal(customer.fullName, 'Aisha Khan');
    assert.equal(customer.email, 'aisha@example.com');
    assert.equal(customer.phone, '9876543210');
    assert.equal(customer.status, 'active');

    assert.notEqual(inserted.passwordHash, 'password123');
    assert.equal(await bcrypt.compare('password123', inserted.passwordHash), true);
});

test('UpdateCustomerUseCase reuses an existing customer phone but rejects another customer duplicate', async () => {
    const repo = {
        findByEmail: async () => null,
        findByPhone: async () => ({ id: 8 }),
        updateCustomer: async () => { throw new Error('must not update a different customer'); }
    };
    const useCase = new UpdateCustomerUseCase(repo);
    await assert.rejects(
        () => useCase.execute('7', {
            fullName: 'Aisha Khan',
            email: null,
            phone: '9876543210',
            status: 'active'
        }),
        (error) => error.statusCode === 409 && error.code === 'PHONE_TAKEN'
    );
});

test('GetCustomerDetailsUseCase maps addresses and aggregate order history without auth fields', async () => {
    const useCase = new GetCustomerDetailsUseCase({
        findCustomerDetailsById: async () => ({
            customer: {
                id: 12,
                full_name: 'Aisha Khan',
                email: null,
                phone: '9876543210',
                status: 'active',
                created_at: '2026-01-01T00:00:00Z',
                password_hash: 'must-not-leak'
            },
            addresses: [{
                id: 1,
                address_type: 'billing',
                label: 'Billing',
                line1: '12 Market Road',
                city: 'Mumbai',
                state: 'Maharashtra',
                postal_code: '400001',
                country: 'India'
            }],
            orderSummary: { order_count: 1, total_order_value: '450.00' },
            orders: [{
                id: 2,
                order_number: 'ORD-1',
                status: 'delivered',
                payment_status: 'paid',
                total: '450.00'
            }]
        })
    });

    const customer = await useCase.execute('12');
    assert.equal(customer.billingAddress.line1, '12 Market Road');
    assert.equal(customer.orderCount, 1);
    assert.equal(customer.totalOrderValue, 450);
    assert.equal(customer.orders[0].orderNumber, 'ORD-1');
    assert.equal(customer.password_hash, undefined);
});

test('GetCustomerOrdersUseCase returns paginated order history', async () => {
    const useCase = new GetCustomerOrdersUseCase({
        findCustomerById: async () => ({ id: 12 }),
        findCustomerOrders: async () => ({
            total: 11,
            rows: [{ id: 2, order_number: 'ORD-1', total: '450.00', created_at: '2026-01-01T00:00:00Z' }]
        })
    });

    const result = await useCase.execute('12', { page: 2, limit: 10 });
    assert.equal(result.orders[0].total, 450);
    assert.equal(result.pagination.totalPages, 2);
    assert.equal(result.pagination.hasPreviousPage, true);
});

test('CreateCustomerUseCase generates random password when invite later', async () => {
    let inserted = null;
    const repo = createMockRepo({
        createCustomer: async (payload) => {
            inserted = payload;
            return {
                id: 8,
                email: payload.email,
                full_name: payload.fullName,
                phone: payload.phone,
                role: 'customer',
                created_at: '2026-01-01T00:00:00Z',
                last_login_at: null
            };
        }
    });

    const useCase = new CreateCustomerUseCase(repo);
    await useCase.execute({
        fullName: 'Zoya Fatima',
        email: 'zoya@example.com',
        phone: '9123456780',
        password: null
    });

    assert.ok(inserted.passwordHash);
    assert.notEqual(inserted.passwordHash, '');
});

test('CreateCustomerUseCase rejects duplicate email', async () => {
    const repo = createMockRepo({
        findByEmail: async () => ({ id: 1, email: 'taken@example.com' })
    });

    const useCase = new CreateCustomerUseCase(repo);

    await assert.rejects(
        () => useCase.execute({
            fullName: 'Test User',
            email: 'taken@example.com',
            phone: '9876543210',
            password: 'password123'
        }),
        error => error.statusCode === 409 && error.code === 'EMAIL_TAKEN'
    );
});

test('CreateCustomerUseCase rejects duplicate phone', async () => {
    const repo = createMockRepo({
        findByEmail: async () => null,
        findByPhone: async () => ({ id: 2, phone: '9876543210' })
    });

    const useCase = new CreateCustomerUseCase(repo);

    await assert.rejects(
        () => useCase.execute({
            fullName: 'Test User',
            email: 'new@example.com',
            phone: '9876543210',
            password: 'password123'
        }),
        error => error.statusCode === 409 && error.code === 'PHONE_TAKEN'
    );
});

test('CreateCustomerUseCase maps unique violation to 409', async () => {
    const repo = createMockRepo({
        findByEmail: async () => null,
        findByPhone: async () => null,
        createCustomer: async () => {
            const err = new Error('duplicate key');
            err.code = '23505';
            err.detail = 'Key (email)=(dup@example.com) already exists';
            throw err;
        }
    });

    const useCase = new CreateCustomerUseCase(repo);

    await assert.rejects(
        () => useCase.execute({
            fullName: 'Test User',
            email: 'dup@example.com',
            phone: '9876543210',
            password: 'password123'
        }),
        error => error.statusCode === 409 && error.code === 'EMAIL_TAKEN'
    );
});

test('users controller create returns 201 on success', async () => {
    const mockUseCase = {
        execute: async () => ({
            id: 10,
            fullName: 'New Customer',
            email: 'new@example.com',
            phone: '9876543210',
            status: 'new',
            registeredAt: '2026-01-01T00:00:00Z',
            lastLoginAt: null
        })
    };

    const controller = createUsersController({
        getCustomersUseCase: { execute: async () => ({ customers: [], pagination: {} }) },
        createCustomerUseCase: mockUseCase
    });

    const req = { body: { fullName: 'New Customer', email: 'new@example.com', phone: '9876543210', password: 'password123' } };
    const res = {
        statusCode: null,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; return this; }
    };

    await controller.create(req, res);

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.customer.fullName, 'New Customer');
});

test('users controller create returns 400 on validation error', async () => {
    const controller = createUsersController({
        getCustomersUseCase: { execute: async () => ({ customers: [], pagination: {} }) },
        createCustomerUseCase: { execute: async () => {} }
    });

    const req = { body: { fullName: '', email: 'invalid', phone: '123', password: 'short' } };
    const res = {
        statusCode: null,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; return this; }
    };

    await controller.create(req, res);

    assert.equal(res.statusCode, 400);
    assert.ok(res.body.error);
});

test('users controller create returns 409 on duplicate', async () => {
    const AppError = (await import('../../../src/core/errors/AppError.js')).default;
    const mockUseCase = {
        execute: async () => { throw new AppError('A customer with this email already exists', 409, 'EMAIL_TAKEN'); }
    };

    const controller = createUsersController({
        getCustomersUseCase: { execute: async () => ({ customers: [], pagination: {} }) },
        createCustomerUseCase: mockUseCase
    });

    const req = { body: { fullName: 'Test', email: 'dup@example.com', phone: '9876543210', password: 'password123' } };
    const res = {
        statusCode: null,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; return this; }
    };

    await controller.create(req, res);

    assert.equal(res.statusCode, 409);
    assert.equal(res.body.error, 'A customer with this email already exists');
});
