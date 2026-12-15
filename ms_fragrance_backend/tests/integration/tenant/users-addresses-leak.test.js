import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from 'pg';
import { createUserRepository } from '../../../src/modules/auth/user.repository.js';
import { createCustomerAddressRepository } from '../../../src/modules/customer/customer-address.repository.js';
import { createCustomerOrderRepository } from '../../../src/modules/customer/customer-order.repository.js';
import { runWithStore } from '../../../src/shared/database/tenant-context.js';

// P0-06 leak test: fake store 9 customer/address/guest-order seeded in a
// rolled-back transaction must be invisible to store-1 user/address calls,
// and a store-1 registration/login/claim must never adopt store-9 data.
// NOTE: same email/phone in two stores still collides on the global uniques
// until migration 012 (P0-11), so probes use distinct values.
//
// Runs ONLY against an operator-named disposable test database:
//   $env:MT3_TEST_DATABASE_URL = 'postgres://USER:PASS@HOST:5432/TEST_DB'
//   node --test tests/integration/tenant/users-addresses-leak.test.js
// Requires migrations 001-010 applied there. Skipped otherwise.

test('user/address repositories + guest claim never cross stores (rolled-back tx)', { skip: !process.env.MT3_TEST_DATABASE_URL }, async () => {
    const client = new Client({ connectionString: process.env.MT3_TEST_DATABASE_URL, ssl: { rejectUnauthorized: false } });
    await client.connect();
    try {
        await client.query('BEGIN');
        const query = (text, values) => client.query(text, values);
        const users = createUserRepository({ query, withTransaction: async (cb) => cb(client) });
        const addresses = createCustomerAddressRepository({ query, withTransaction: async (cb) => cb(client) });
        const orders = createCustomerOrderRepository({ query, withTransaction: async (cb) => cb(client) });
        const asStore = (id, fn) => runWithStore({ id, slug: `store-${id}` }, fn);

        const store9 = (await client.query(
            `INSERT INTO public.stores (slug, name) VALUES ('zz-leak-probe-9', 'Leak Probe 9') RETURNING id`
        )).rows[0].id;
        const user9 = (await client.query(
            `INSERT INTO public.users (email, password_hash, role, full_name, phone, store_id)
             VALUES ('zz9@leakprobe.test', 'hash', 'customer', 'ZZ Nine', '9000000009', $1) RETURNING id`, [store9]
        )).rows[0].id;
        const user1 = (await client.query(
            `INSERT INTO public.users (email, password_hash, role, full_name, phone, store_id)
             VALUES ('zz1@leakprobe.test', 'hash', 'customer', 'ZZ One', '9000000001', 1) RETURNING id`
        )).rows[0].id;
        const addr9 = (await client.query(
            `INSERT INTO public.addresses (user_id, full_name, phone, line1, city, state, postal_code, store_id)
             VALUES ($1, 'ZZ Nine', '9000000009', '9 Lane', 'Pune', 'MH', '411001', $2) RETURNING id`, [user9, store9]
        )).rows[0].id;
        const guest9 = (await client.query(
            `INSERT INTO public.orders (order_number, contact_name, contact_phone, shipping_address, store_id)
             VALUES ('ZZLEAK9', 'ZZ Nine', '9000000009', '{"phone":"9000000009","email":"zz9@leakprobe.test"}'::jsonb, $1) RETURNING id`,
            [store9]
        )).rows[0].id;

        // Store 1 cannot find, list, update or claim store 9 data.
        assert.equal(await asStore(1, () => users.findByEmail('zz9@leakprobe.test')), null);
        assert.equal(await asStore(1, () => users.findByPhone('9000000009')), null);
        assert.equal(await asStore(1, () => users.findCustomerById(user9)), null);
        assert.equal(await asStore(1, () => users.findCustomerCredentialsById(user9)), null);
        assert.equal((await asStore(1, () => users.findAllCustomers({ search: 'zz9@leakprobe' }))).total, 0);
        assert.equal(await asStore(1, () => users.updateCustomerProfile(user9, { fullName: 'Hijacked', phone: '9000000000' })), null);
        assert.deepEqual(await asStore(1, () => addresses.list(user9)), []);
        assert.equal(await asStore(1, () => addresses.findById(user9, addr9)), null);
        assert.equal(await asStore(1, () => orders.claimGuestOrders(user1, { phone: '9000000009', email: 'zz9@leakprobe.test' })), 0);

        // Store 1 create stamps store_id=1.
        const created = await asStore(1, () => users.createCustomer({
            email: 'zz1new@leakprobe.test', passwordHash: 'hash', fullName: 'ZZ One New', phone: '9000000002',
        }));
        const stamp = await client.query(`SELECT store_id FROM public.users WHERE id = $1`, [created.id]);
        assert.equal(Number(stamp.rows[0].store_id), 1);

        // Store 9 sees its own data and claims its own guest order.
        assert.equal((await asStore(store9, () => users.findByEmail('zz9@leakprobe.test'))).id, user9);
        assert.equal((await asStore(store9, () => addresses.list(user9))).length, 1);
        assert.equal(await asStore(store9, () => orders.claimGuestOrders(user9, { phone: '9000000009' })), 1);

        // Store-9 rows intact after all store-1 attempts.
        const intactUser = await client.query(`SELECT full_name FROM public.users WHERE id = $1`, [user9]);
        assert.equal(intactUser.rows[0].full_name, 'ZZ Nine');
        const claimed = await client.query(`SELECT user_id FROM public.orders WHERE id = $1`, [guest9]);
        assert.equal(Number(claimed.rows[0].user_id), user9);
    } finally {
        await client.query('ROLLBACK').catch(() => {});
        await client.end();
    }
});
