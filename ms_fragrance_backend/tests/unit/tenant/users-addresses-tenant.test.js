import test from 'node:test';
import assert from 'node:assert/strict';
import { createUserRepository } from '../../../src/modules/auth/user.repository.js';
import { createCustomerAddressRepository } from '../../../src/modules/customer/customer-address.repository.js';
import { createCustomerOrderRepository } from '../../../src/modules/customer/customer-order.repository.js';
import { mapCustomerUniqueViolation } from '../../../src/modules/users/unique-violation.js';

test('unique-violation mapping recognises the composite store indexes (P0-11)', () => {
    const email = mapCustomerUniqueViolation({ code: '23505', constraint: 'users_store_email_lower_uniq', detail: 'Key (store_id, lower(email))=(9, a@b.com) already exists.' });
    assert.equal(email?.code, 'EMAIL_TAKEN');
    const phone = mapCustomerUniqueViolation({ code: '23505', constraint: 'users_store_phone_uniq', detail: 'Key (store_id, phone_normalized)=(9, 9876543210) already exists.' });
    assert.equal(phone?.code, 'PHONE_TAKEN');
});
import { runWithStore } from '../../../src/shared/database/tenant-context.js';

// P0-06 (docs/MULTITENANT_P0_PLAN.md): user + address repositories and the
// guest-order claim must scope every statement by ALS store_id. The
// rolled-back-DB variant is tests/integration/tenant/users-addresses-leak.test.js.

function recordingQuery(row = { id: 5 }) {
    const calls = [];
    const query = async (text, values) => {
        calls.push({ text: String(text), values });
        if (String(text).includes('COUNT(*)')) return { rows: [{ total: 0, order_count: 0, total_order_value: 0 }] };
        return { rows: [row] };
    };
    return { calls, query };
}

const asStore = (id, fn) => runWithStore({ id, slug: `store-${id}` }, fn);
const last = (calls) => calls.at(-1);

test('user lookups are scoped to the current store', async () => {
    const { calls, query } = recordingQuery();
    const repo = createUserRepository({ query });

    await asStore(9, () => repo.findByUsernameOrEmail('bob'));
    assert.match(last(calls).text, /store_id\s*=\s*\$2/);
    assert.deepEqual(last(calls).values, ['bob', 9]);

    await asStore(9, () => repo.findByEmail('bob@example.com'));
    assert.match(last(calls).text, /store_id\s*=\s*\$2/);
    assert.deepEqual(last(calls).values, ['bob@example.com', 9]);

    await asStore(9, () => repo.findByPhone('+91 98765 43210'));
    assert.match(last(calls).text, /store_id\s*=\s*\$2/);
    assert.deepEqual(last(calls).values, ['9876543210', 9]);

    await asStore(9, () => repo.findCustomerById(5));
    assert.match(last(calls).text, /store_id\s*=\s*\$2/);
    assert.deepEqual(last(calls).values, [5, 9]);

    await asStore(9, () => repo.findCustomerCredentialsById(5));
    assert.deepEqual(last(calls).values, [5, 9]);
});

test('user writes are scoped and stamp store_id', async () => {
    const { calls, query } = recordingQuery();
    const repo = createUserRepository({ query });

    await asStore(9, () => repo.createCustomer({
        email: 'bob@example.com', passwordHash: 'hash', fullName: 'Bob', phone: '9876543210',
        billingAddress: { fullName: 'Bob', phone: '9876543210', line1: '1 St', city: 'Pune', state: 'MH', postalCode: '411001' },
    }));
    const userInsert = calls.find((c) => c.text.includes('INSERT INTO public.users'));
    assert.match(userInsert.text, /store_id/);
    assert.equal(userInsert.values.at(-1), 9);
    const addrInsert = calls.find((c) => c.text.includes('INSERT INTO public.addresses'));
    assert.match(addrInsert.text, /store_id/);
    // P0-11: conflict target is the composite unique from migration 012.
    assert.match(addrInsert.text, /ON CONFLICT \(store_id, user_id, address_type\) WHERE address_type IS NOT NULL/);
    assert.equal(addrInsert.values.at(-1), 9);

    await asStore(9, () => repo.updateCustomer(5, {
        fullName: 'Bob', email: 'bob@example.com', phone: '9876543210', status: 'active',
    }));
    assert.match(last(calls).text, /store_id\s*=\s*\$8/);
    assert.deepEqual(last(calls).values.slice(-2), [5, 9]);

    await asStore(9, () => repo.updateCustomerProfile(5, { fullName: 'Bob', phone: '9000000000' }));
    assert.match(last(calls).text, /store_id\s*=\s*\$4/);
    assert.deepEqual(last(calls).values, ['Bob', '9000000000', 5, 9]);

    await asStore(9, () => repo.updatePasswordHash(5, 'newhash'));
    assert.match(last(calls).text, /store_id\s*=\s*\$3/);
    assert.deepEqual(last(calls).values, ['newhash', 5, 9]);

    await asStore(9, () => repo.touchLastLogin(5));
    assert.match(last(calls).text, /store_id\s*=\s*\$2/);
    assert.deepEqual(last(calls).values, [5, 9]);
});

test('customer details/orders queries are scoped (join included)', async () => {
    const { calls, query } = recordingQuery();
    const repo = createUserRepository({ query });

    await asStore(9, () => repo.findCustomerDetailsById(5));
    const main = calls[0];
    assert.match(main.text, /u\.store_id\s*=\s*\$2/);
    assert.match(main.text, /o\.store_id\s*=\s*u\.store_id/);
    assert.deepEqual(main.values, [5, 9]);
    const addr = calls.find((c) => c.text.includes('FROM public.addresses'));
    assert.match(addr.text, /store_id\s*=\s*\$2/);
    assert.deepEqual(addr.values, [5, 9]);

    await asStore(9, () => repo.findCustomerOrders(5, { page: 2, limit: 10 }));
    assert.match(last(calls).text, /store_id\s*=\s*\$2/);
    assert.deepEqual(last(calls).values, [5, 9, 10, 10]);
});

test('findAllCustomers puts store_id first and shifts search/status params', async () => {
    const { calls, query } = recordingQuery();
    const repo = createUserRepository({ query });

    await asStore(9, () => repo.findAllCustomers({ search: 'bob', status: 'active', page: 1, limit: 10 }));
    assert.match(calls[0].text, /store_id = \$1/);
    assert.deepEqual(calls[0].values, [9, '%bob%', 'active']);
    assert.match(calls[0].text, /status = \$3/);

    await asStore(9, () => repo.findAllCustomers({ search: '9876543210', page: 1, limit: 10 }));
    assert.deepEqual(calls.at(-2).values, [9, '%9876543210%', '%9876543210%', '%9876543210%']);
    assert.match(calls.at(-2).text, /ILIKE \$2/);
    assert.match(calls.at(-2).text, /ILIKE \$4/);
});

test('address repository scopes every statement and stamps inserts', async () => {
    const calls = [];
    const client = {
        async query(text, values) {
            calls.push({ text: String(text), values });
            if (String(text).includes('COUNT')) return { rows: [{ total: 1 }] };
            if (String(text).includes('DELETE')) return { rows: [{ id: 3, is_default: false }] };
            return { rows: [{ id: 3 }] };
        },
    };
    const withTransaction = async (cb) => cb(client);
    const query = async (text, values) => { calls.push({ text: String(text), values }); return { rows: [{ id: 3, total: 1 }] }; };
    const repo = createCustomerAddressRepository({ query, withTransaction });
    const payload = {
        label: 'Home', fullName: 'Bob', phone: '9876543210', line1: '1 St', line2: null,
        city: 'Pune', state: 'MH', postalCode: '411001', country: 'India', isDefault: false,
    };

    await asStore(9, () => repo.list(5));
    assert.match(last(calls).text, /store_id\s*=\s*\$2/);
    assert.deepEqual(last(calls).values, [5, 9]);

    await asStore(9, () => repo.findById(5, 3));
    assert.deepEqual(last(calls).values, [5, 3, 9]);

    await asStore(9, () => repo.count(5));
    assert.deepEqual(last(calls).values, [5, 9]);

    await asStore(9, () => repo.create(5, payload));
    const insert = calls.find((c) => c.text.includes('INSERT INTO public.addresses'));
    assert.match(insert.text, /store_id/);
    assert.equal(insert.values.at(-1), 9);

    await asStore(9, () => repo.update(5, 3, payload));
    assert.match(last(calls).text, /store_id\s*=\s*\$13/);
    assert.deepEqual(last(calls).values.slice(-3), [5, 3, 9]);

    await asStore(9, () => repo.setDefault(5, 3));
    assert.match(last(calls).text, /store_id\s*=\s*\$3/);
    assert.deepEqual(last(calls).values, [5, 3, 9]);

    await asStore(9, () => repo.remove(5, 3));
    const del = calls.find((c) => c.text.includes('DELETE FROM public.addresses'));
    assert.match(del.text, /store_id\s*=\s*\$3/);
    assert.deepEqual(del.values, [5, 3, 9]);
});

test('claimGuestOrders only claims guest orders in the current store', async () => {
    const { calls, query } = recordingQuery();
    const repo = createCustomerOrderRepository({ query });

    const claimed = await asStore(9, () => repo.claimGuestOrders(7, { phone: '9876543210', email: 'A@B.com' }));
    assert.equal(claimed, 1);
    assert.match(last(calls).text, /store_id\s*=\s*\$2/);
    assert.deepEqual(last(calls).values, [7, 9, '%9876543210', 'a@b.com']);
});

test('user repository falls back to store 1 without tenant context', async () => {
    const { calls, query } = recordingQuery();
    const repo = createUserRepository({ query });

    await repo.findByEmail('bob@example.com');
    assert.deepEqual(last(calls).values, ['bob@example.com', 1]);
});
