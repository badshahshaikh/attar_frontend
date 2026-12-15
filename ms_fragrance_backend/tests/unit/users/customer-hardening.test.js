import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://user:password@localhost:5432/database';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

import CreateCustomerUseCase from '../../../src/modules/users/application/use-cases/CreateCustomerUseCase.js';
import UpdateCustomerUseCase from '../../../src/modules/users/application/use-cases/UpdateCustomerUseCase.js';
import { createUserRepository } from '../../../src/modules/auth/user.repository.js';
import { createCustomerOrderRepository } from '../../../src/modules/customer/customer-order.repository.js';

function uniqueViolation({ detail = '', constraint = '' } = {}) {
    const error = new Error('duplicate key value violates unique constraint');
    error.code = '23505';
    error.detail = detail;
    error.constraint = constraint;
    return error;
}

function customerRow(overrides = {}) {
    return {
        id: 7,
        email: null,
        full_name: 'Aisha Khan',
        phone: '9876543210',
        alternate_phone: null,
        customer_notes: null,
        status: 'active',
        role: 'customer',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        last_login_at: null,
        ...overrides
    };
}

test('UpdateCustomerUseCase maps a phone unique violation (detail) to 409 PHONE_TAKEN', async () => {
    let attemptedUpdate = false;
    const useCase = new UpdateCustomerUseCase({
        findByEmail: async () => null,
        findByPhone: async () => null,
        updateCustomer: async () => {
            attemptedUpdate = true;
            throw uniqueViolation({ detail: 'Key (phone_normalized)=(9876543210) already exists.' });
        }
    });

    await assert.rejects(
        () => useCase.execute('7', { fullName: 'Aisha', email: null, phone: '9876543210', status: 'active' }),
        error => error.statusCode === 409
            && error.code === 'PHONE_TAKEN'
            && /phone number/.test(error.message)
    );
    assert.equal(attemptedUpdate, true);
});

test('UpdateCustomerUseCase maps a phone violation by constraint name when detail is absent', async () => {
    const useCase = new UpdateCustomerUseCase({
        findByEmail: async () => null,
        findByPhone: async () => null,
        updateCustomer: async () => {
            throw uniqueViolation({ constraint: 'users_phone_normalized_uniq' });
        }
    });

    await assert.rejects(
        () => useCase.execute('7', { fullName: 'Aisha', email: null, phone: '9876543210', status: 'active' }),
        error => error.statusCode === 409 && error.code === 'PHONE_TAKEN'
    );
});

test('CreateCustomerUseCase maps a phone unique violation to 409 PHONE_TAKEN', async () => {
    const useCase = new CreateCustomerUseCase({
        findByEmail: async () => null,
        findByPhone: async () => null,
        createCustomer: async () => {
            throw uniqueViolation({ constraint: 'users_phone_normalized_uniq' });
        }
    });

    await assert.rejects(
        () => useCase.execute({
            fullName: 'Aisha Khan',
            email: null,
            phone: '9876543210',
            password: 'password123'
        }),
        error => error.statusCode === 409 && error.code === 'PHONE_TAKEN'
    );
});

test('CreateCustomerUseCase maps an email unique violation to 409 EMAIL_TAKEN', async () => {
    const useCase = new CreateCustomerUseCase({
        findByEmail: async () => null,
        findByPhone: async () => null,
        createCustomer: async () => {
            throw uniqueViolation({ detail: 'Key (lower(email))=(dup@example.com) already exists.' });
        }
    });

    await assert.rejects(
        () => useCase.execute({
            fullName: 'Aisha Khan',
            email: 'dup@example.com',
            phone: '9876543210',
            password: 'password123'
        }),
        error => error.statusCode === 409 && error.code === 'EMAIL_TAKEN'
    );
});

function repositoryWithClient({ userRow = customerRow() } = {}) {
    const calls = [];
    const client = {
        query: async (sql, values) => {
            calls.push({ sql, values });
            if (sql.includes('UPDATE public.users')) return { rows: [userRow] };
            return { rows: [] };
        }
    };
    const repository = createUserRepository({
        query: async () => ({ rows: [] }),
        withTransaction: async (callback) => callback(client)
    });
    return { repository, calls };
}

const address = {
    fullName: 'Aisha Khan',
    phone: '9876543210',
    line1: '12 Carter Road',
    line2: null,
    city: 'Mumbai',
    state: 'MH',
    postalCode: '400050',
    country: 'India'
};

const updateFields = {
    fullName: 'Aisha Khan',
    email: null,
    phone: '9876543210',
    alternatePhone: null,
    notes: null,
    status: 'active'
};

test('address save is an upsert on (store_id, user_id, address_type), not delete + recreate', async () => {
    const { repository, calls } = repositoryWithClient();

    await repository.updateCustomer(7, { ...updateFields, billingAddress: address });

    const addressCalls = calls.filter(call => call.sql.includes('public.addresses'));
    assert.equal(addressCalls.length, 1);
    assert.match(addressCalls[0].sql, /INSERT INTO public\.addresses/);
    assert.match(addressCalls[0].sql, /ON CONFLICT \(store_id, user_id, address_type\)/);
    assert.match(addressCalls[0].sql, /DO UPDATE SET/);
    assert.doesNotMatch(addressCalls[0].sql, /DELETE/);
    // id/created_at are never in the SET list, so the row identity is kept.
    assert.doesNotMatch(addressCalls[0].sql, /SET[\s\S]*\bcreated_at\b/);
});

test('omitted addresses are left untouched and an explicit empty address clears the row', async () => {
    const omitted = repositoryWithClient();
    await omitted.repository.updateCustomer(7, updateFields);
    assert.equal(omitted.calls.filter(call => call.sql.includes('public.addresses')).length, 0);

    const cleared = repositoryWithClient();
    await cleared.repository.updateCustomer(7, { ...updateFields, billingAddress: null });
    const deletes = cleared.calls.filter(call => call.sql.includes('DELETE FROM public.addresses'));
    assert.equal(deletes.length, 1);
    assert.match(deletes[0].sql, /address_type = \$2/);
});

test('manual-order customer lookup reuses by id and falls back to normalised phone', async () => {
    const calls = [];
    const repository = createCustomerOrderRepository({
        query: async (sql, values) => {
            calls.push({ sql, values });
            if (sql.includes('WHERE id = $1')) return { rows: [] };
            return { rows: [{ id: 9, full_name: 'Reused Customer', email: null, phone: '9876543210' }] };
        },
        withTransaction: async (callback) => callback({ query: async () => ({ rows: [] }) })
    });

    const customer = await repository.findCustomerForManualOrder({
        id: 7,
        phone: '+91 98765 43210'
    });

    assert.equal(customer.id, 9);
    assert.equal(calls.length, 2);
    // P0-07: store_id appended as final param on both lookups (fallback 1).
    assert.deepEqual(calls[0].values, [7, 1]);
    assert.deepEqual(calls[1].values, ['9876543210', 1]);
    assert.match(calls[1].sql, /RIGHT\(REGEXP_REPLACE/);
});
