import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { createAuthService } from '../../../src/modules/auth/auth.service.js';
import { createAuthenticate, createCustomerAuthMiddleware } from '../../../src/shared/middleware/authenticate.js';
import { config } from '../../../src/config/env.js';
import { setAuthCookie, setCustomerCookie } from '../../../src/modules/auth/auth.cookie.js';

// P0-09 (docs/MULTITENANT_P0_PLAN.md): JWTs carry store_id; verification with
// TENANT_MODE=on rejects cross-store claims (401). Legacy claim-less tokens
// are accepted ONLY for the default store 'ms-fragrance'.

const SECRET = 'test-secret-for-mt3-09';
const hash = bcrypt.hashSync('pw123456', 4);

function mockRes() {
    return {
        statusCode: null,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; return this; },
    };
}

async function runMiddleware(mw, req) {
    const res = mockRes();
    let nextCalled = false;
    await mw(req, res, () => { nextCalled = true; });
    return { res, nextCalled };
}

test('admin and customer tokens carry the store_id claim from the user row', async () => {
    const adminRow = { id: 7, username: 'boss', email: 'boss@example.com', role: 'admin', store_id: 9, password_hash: hash };
    const customerRow = { id: 8, email: 'c@example.com', role: 'customer', status: 'active', store_id: 9, password_hash: hash, phone: '9000000009', full_name: 'C Nine', created_at: new Date().toISOString() };
    const service = createAuthService({
        userRepository: {
            findByUsernameOrEmail: async () => adminRow,
            findByEmail: async () => customerRow,
            findByPhone: async () => null,
            createCustomer: async () => customerRow,
            touchLastLogin: async () => {},
        },
        orderRepository: { claimGuestOrders: async () => 0 },
    });

    const admin = await service.login({ username: 'boss', password: 'pw123456' });
    assert.equal(jwt.decode(admin.token).storeId, 9);
    assert.equal(admin.payload.storeId, 9);

    const customer = await service.customerLogin({ email: 'c@example.com', password: 'pw123456' });
    assert.equal(jwt.decode(customer.token).storeId, 9);

    const registerService = createAuthService({
        userRepository: {
            findByEmail: async () => null,
            findByPhone: async () => null,
            createCustomer: async () => customerRow,
        },
        orderRepository: { claimGuestOrders: async () => 0 },
    });
    const registered = await registerService.register({ fullName: 'C Nine', email: 'c@example.com', phone: '9000000009', password: 'pw123456' });
    assert.equal(jwt.decode(registered.token).storeId, 9);
});

test('admin authenticate: matching store passes, mismatched claim is 401 (mode on)', async () => {
    const authenticate = createAuthenticate({ jwtSecret: SECRET, backendServiceKey: '', mode: 'on' });
    const token9 = jwt.sign({ id: 7, role: 'admin', storeId: 9 }, SECRET);

    const okReq = { cookies: { jwt: token9 }, headers: {}, store: { id: 9, slug: 'other-store' } };
    const ok = await runMiddleware(authenticate, okReq);
    assert.equal(ok.nextCalled, true);
    assert.equal(okReq.user.storeId, 9);

    const badReq = { cookies: { jwt: token9 }, headers: {}, store: { id: 1, slug: 'ms-fragrance' } };
    const bad = await runMiddleware(authenticate, badReq);
    assert.equal(bad.nextCalled, false);
    assert.equal(bad.res.statusCode, 401);
});

test('admin authenticate: legacy claim-less token accepted only for ms-fragrance', async () => {
    const authenticate = createAuthenticate({ jwtSecret: SECRET, backendServiceKey: '', mode: 'on' });
    const legacy = jwt.sign({ id: 7, role: 'admin' }, SECRET);

    const def = await runMiddleware(authenticate, { cookies: { jwt: legacy }, headers: {}, store: { id: 1, slug: 'ms-fragrance' } });
    assert.equal(def.nextCalled, true);

    const other = await runMiddleware(authenticate, { cookies: { jwt: legacy }, headers: {}, store: { id: 9, slug: 'other-store' } });
    assert.equal(other.nextCalled, false);
    assert.equal(other.res.statusCode, 401);
});

test('admin authenticate: mode off accepts any valid legacy/claimed token (byte-identical legacy path)', async () => {
    const authenticate = createAuthenticate({ jwtSecret: SECRET, backendServiceKey: '', mode: 'off' });
    const legacy = jwt.sign({ id: 7, role: 'admin' }, SECRET);
    const { nextCalled } = await runMiddleware(authenticate, { cookies: { jwt: legacy }, headers: {}, store: { id: 9, slug: 'other-store' } });
    assert.equal(nextCalled, true);
});

test('service key is scoped to the resolved store (default store when flag off)', async () => {
    const on = createAuthenticate({ jwtSecret: SECRET, backendServiceKey: 'svc-key', mode: 'on' });
    const reqOn = { cookies: {}, headers: { authorization: 'Bearer svc-key' }, store: { id: 9, slug: 'other-store' } };
    const rOn = await runMiddleware(on, reqOn);
    assert.equal(rOn.nextCalled, true);
    assert.equal(reqOn.user.source, 'service_key');
    assert.equal(reqOn.user.storeId, 9);

    const off = createAuthenticate({ jwtSecret: SECRET, backendServiceKey: 'svc-key', mode: 'off' });
    const reqOff = { cookies: {}, headers: { authorization: 'Bearer svc-key' }, store: { id: 1, slug: 'ms-fragrance' } };
    const rOff = await runMiddleware(off, reqOff);
    assert.equal(rOff.nextCalled, true);
    assert.equal(reqOff.user.storeId, 1);
});

test('customer authenticate: mismatched claim 401, legacy only for ms-fragrance, optional degrades to guest', async () => {
    const { authenticateCustomer, optionalCustomerAuth } = createCustomerAuthMiddleware({
        checkActiveCustomer: async () => true,
        jwtSecret: SECRET,
        mode: 'on',
    });
    const token9 = jwt.sign({ id: 8, email: 'c@example.com', role: 'customer', storeId: 9 }, SECRET);
    const legacy = jwt.sign({ id: 8, email: 'c@example.com', role: 'customer' }, SECRET);

    const okReq = { cookies: { customer_jwt: token9 }, headers: {}, store: { id: 9, slug: 'other-store' } };
    assert.equal((await runMiddleware(authenticateCustomer, okReq)).nextCalled, true);
    assert.equal(okReq.customer.storeId, 9);

    const bad = await runMiddleware(authenticateCustomer, { cookies: { customer_jwt: token9 }, headers: {}, store: { id: 1, slug: 'ms-fragrance' } });
    assert.equal(bad.nextCalled, false);
    assert.equal(bad.res.statusCode, 401);

    const legacyOther = await runMiddleware(authenticateCustomer, { cookies: { customer_jwt: legacy }, headers: {}, store: { id: 9, slug: 'other-store' } });
    assert.equal(legacyOther.nextCalled, false);
    assert.equal(legacyOther.res.statusCode, 401);

    const legacyDefault = await runMiddleware(authenticateCustomer, { cookies: { customer_jwt: legacy }, headers: {}, store: { id: 1, slug: 'ms-fragrance' } });
    assert.equal(legacyDefault.nextCalled, true);

    const optReq = { cookies: { customer_jwt: token9 }, headers: {}, store: { id: 1, slug: 'ms-fragrance' } };
    const opt = await runMiddleware(optionalCustomerAuth, optReq);
    assert.equal(opt.nextCalled, true);
    assert.equal(optReq.customer, null);
});

test('cookies keep names/flags and carry no Domain (not shared across store domains)', () => {
    for (const cookie of [config.auth.cookie, config.auth.customerCookie]) {
        assert.equal(cookie.httpOnly, true);
        assert.equal(Object.hasOwn(cookie, 'domain'), false, 'no Domain attribute => host-only cookie');
    }
    assert.equal(config.auth.cookie.name, 'jwt');
    assert.equal(config.auth.customerCookie.name, 'customer_jwt');

    const captured = [];
    const res = { cookie: (name, value, opts) => captured.push({ name, opts }) };
    setAuthCookie(res, 'tok');
    setCustomerCookie(res, 'tok2');
    assert.equal(Object.hasOwn(captured[0].opts, 'domain'), false);
    assert.equal(Object.hasOwn(captured[1].opts, 'domain'), false);
    assert.equal(captured[0].opts.httpOnly, true);
});
