import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://user:password@localhost:5432/database';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

import CreateCustomerUseCase from '../../../src/modules/users/application/use-cases/CreateCustomerUseCase.js';
import { validateCreateCustomer } from '../../../src/modules/users/users.validator.js';
import { validateCustomerListQuery } from '../../../src/modules/users/users.validator.js';
import { createUsersController } from '../../../src/modules/users/users.controller.js';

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
    assert.deepEqual(validateCustomerListQuery({}), { page: 1, limit: 50, search: '' });
    assert.deepEqual(validateCustomerListQuery({ page: '0', limit: '200', search: '  test  ' }), { page: 1, limit: 100, search: 'test' });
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
    assert.equal(customer.status, 'new');

    assert.notEqual(inserted.passwordHash, 'password123');
    assert.equal(await bcrypt.compare('password123', inserted.passwordHash), true);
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
