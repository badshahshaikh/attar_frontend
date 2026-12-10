// api-smoke.mjs — API1 diagnose-only smoke test (plain Node fetch, no deps).
// Usage:
//   $env:ADMIN_USERNAME='...'; $env:ADMIN_PASSWORD='...'
//   $env:BASE_URL='http://localhost:5000'   (optional, default localhost:5000)
//   node scripts/api-smoke.mjs [--area=all|customers|orders|returns|rest] [--allow-remote] [--log-file=<path>]
// Creates only "ZZ Test ..." rows (phone 90000xxxxx), then deactivates customers
// and cancels orders. Never prints passwords, tokens, cookies or connection strings.
import fs from 'node:fs';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : dflt;
};
const hasFlag = (name) => args.includes(`--${name}`);
const AREA = opt('area', 'all');
const ALLOW_REMOTE = hasFlag('allow-remote');
const LOG_FILE = opt('log-file', process.env.SMOKE_LOG_FILE || '');
const BASE_URL = String(process.env.BASE_URL || 'http://localhost:5000').replace(/\/+$/, '');
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || '';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';

if (hasFlag('help')) {
  console.log('Set ADMIN_USERNAME and ADMIN_PASSWORD (and optionally BASE_URL, default http://localhost:5000), then re-run.');
  process.exit(0);
}
if (!ADMIN_USERNAME || !ADMIN_PASSWORD) {
  console.error('Missing ADMIN_USERNAME / ADMIN_PASSWORD environment variables. Set them first, e.g.:');
  console.error("  $env:ADMIN_USERNAME='<admin username>'; $env:ADMIN_PASSWORD='<admin password>'");
  console.error("  $env:BASE_URL='http://localhost:5000'   # optional");
  console.error('Then: node scripts/api-smoke.mjs');
  process.exit(2);
}
let host = '';
try { host = new URL(BASE_URL).hostname; } catch { console.error(`Invalid BASE_URL: ${BASE_URL}`); process.exit(2); }
const LOCAL = ['localhost', '127.0.0.1', '::1'].includes(host);
if (!LOCAL && !ALLOW_REMOTE) {
  console.error(`Refusing to run against non-localhost BASE_URL host "${host}". Pass --allow-remote to override.`);
  process.exit(2);
}
if (!['all', 'customers', 'orders', 'returns', 'rest'].includes(AREA)) {
  console.error(`Unknown --area=${AREA} (all|customer|orders|returns|rest)`);
  process.exit(2);
}

const RUN = String(Date.now() % 100000).padStart(5, '0'); // 5 digits -> phone 90000xxxxx
const phone = (n) => `90000${String(n).padStart(5, '0')}`;
const P = { a: phone(Number(RUN)), b: phone(Number(RUN) + 1), c: phone(Number(RUN) + 2), guest: phone(Number(RUN) + 3) };
const email = (tag) => `zztest-${tag}-${RUN}@example.com`;
const ADDR = (name, ph) => ({
  fullName: name, phone: ph, line1: 'ZZ Test Street 1', line2: '',
  city: 'Mumbai', state: 'Maharashtra', postalCode: '400001', country: 'India',
});

const results = [];
const created = { customers: [], orders: [], returns: [] };
const state = { product: null, size: '', customerA: null, customerB: null, storefront: null, customerToken: '', manualOrder: null, storefrontOrder: null, guestOrder: null, deliveredOrder: null, zzReturn: null, adminOk: false };

function redact(text) {
  return String(text || '')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '<email>')
    .replace(/\+?\d[\d\s-]{8,}\d/g, '<phone>')
    .replace(/\s+/g, ' ').trim().slice(0, 260);
}
function errText(json, text) {
  const m = json?.error || json?.message || '';
  return redact(m || (json ? '' : text));
}

// Minimal cookie jar (values never printed).
class Jar {
  constructor() { this.map = new Map(); }
  capture(res) {
    const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    for (const c of list) {
      const pair = c.split(';')[0];
      const i = pair.indexOf('=');
      if (i > 0) this.map.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
  }
  header() { return [...this.map.entries()].map(([k, v]) => `${k}=${v}`).join('; '); }
  get(name) { return this.map.get(name) || ''; }
}
const adminJar = new Jar();
const customerJar = new Jar();

async function req(method, path, { body, jar, headers = {}, timeoutMs = 15000 } = {}) {
  const started = performance.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let status = 0; let text = ''; let json = null; let resHeaders = null;
  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      method,
      signal: ctrl.signal,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(jar && jar.header() ? { Cookie: jar.header() } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    status = res.status; resHeaders = res.headers;
    if (jar) jar.capture(res);
    text = await res.text();
    try { json = JSON.parse(text); } catch { json = null; }
  } catch (e) {
    return { status: 0, json: null, text: '', ms: Math.round(performance.now() - started), error: redact(e.name === 'AbortError' ? 'timeout' : e.message) };
  } finally { clearTimeout(timer); }
  return { status, json, text, ms: Math.round(performance.now() - started), headers: resHeaders };
}

function record(area, name, method, path, expect, r, check, note = '') {
  const wanted = Array.isArray(expect) ? expect : [expect];
  let pass = wanted.includes(r.status);
  let why = '';
  if (pass && check) {
    try { const c = check(r.json, r); if (c === false) { pass = false; why = 'response shape check failed'; } else if (typeof c === 'string') why = c; }
    catch (e) { pass = false; why = redact(e.message); }
  }
  const verdict = pass ? 'PASS' : 'FAIL';
  const err = pass ? '' : errText(r.json, r.text) || r.error || '';
  results.push({ area, name, method, path, status: r.status, ms: r.ms, verdict, expect: wanted.join('/'), err, why, note });
  console.log(`${verdict} [${area}] ${method} ${path} -> ${r.status} (${r.ms}ms) expect ${wanted.join('/')}${err ? ` :: ${err}` : ''}${why ? ` :: ${why}` : ''}`);
  return pass;
}
function skip(area, name, method, path, reason) {
  results.push({ area, name, method, path, status: 0, ms: 0, verdict: 'SKIP', expect: '-', err: '', why: reason, note: '' });
  console.log(`SKIP [${area}] ${method} ${path} :: ${reason}`);
}
const want = (area) => AREA === 'all' || AREA === area;

// ---------- shared setup helpers (not counted except where noted) ----------
async function loginAdmin() {
  const r = await req('POST', '/api/auth/login', { body: { username: ADMIN_USERNAME, password: ADMIN_PASSWORD }, jar: adminJar });
  const ok = record('auth', 'admin login (jwt cookie)', 'POST', '/api/auth/login', 200, r, (j) => Boolean(j?.user?.id));
  state.adminOk = ok;
  return ok;
}
async function pickProduct() {
  const r = await req('GET', '/api/products?page=1&limit=50', {});
  const list = r.json?.products || [];
  const good = list.find((p) => p.inStock && Number(p.stockQuantity) >= 2 && Number(p.stockQuantity) <= 90 && (!Array.isArray(p.variants) || p.variants.length === 0));
  state.product = good || list.find((p) => p.inStock && Number(p.stockQuantity) > 0) || null;
  if (state.product) {
    const p = state.product;
    state.size = (Array.isArray(p.sizes) && p.sizes[0]) || (p.sizePricing && Object.keys(p.sizePricing)[0]) || '';
  }
  return r;
}
async function createCustomer(tag, ph, { withPassword = false, status = 'active' } = {}) {
  const body = {
    fullName: `ZZ Test Customer ${tag}`, email: email(tag), phone: ph, status, notes: 'ZZ Test note',
    billingAddress: ADDR(`ZZ Test Customer ${tag}`, ph), shippingAddress: ADDR(`ZZ Test Customer ${tag}`, ph),
    ...(withPassword ? { password: 'ZZTest123' } : {}),
  };
  const r = await req('POST', '/api/users', { body, jar: adminJar });
  return { r, body };
}
async function ensureCustomerA() {
  if (state.customerA) return state.customerA;
  const { r } = await createCustomer('A', P.a);
  if (r.status === 201 && r.json?.customer?.id) { state.customerA = r.json.customer; created.customers.push({ id: r.json.customer.id, label: 'ZZ Test Customer A', phone: P.a, email: email('a') }); }
  return state.customerA;
}
async function ensureStorefrontCustomer() {
  // Registered storefront customer (also used for the non-admin 403 checks).
  if (state.storefront) return state.storefront;
  const r = await req('POST', '/api/auth/customer/register', {
    body: { fullName: 'ZZ Test Storefront', email: email('storefront'), phone: P.c, password: 'ZZTest123' },
  });
  if ((r.status === 201 || r.status === 200) && r.json?.user?.id) {
    state.storefront = r.json.user;
    created.customers.push({ id: r.json.user.id, label: 'ZZ Test Storefront', phone: P.c, email: email('storefront') });
  } else if (r.status === 409) {
    // Already created by an earlier run with same suffix window: sign in instead.
    const login = await req('POST', '/api/auth/customer/login', { body: { email: email('storefront'), password: 'ZZTest123' }, jar: customerJar });
    if (login.json?.user?.id) { state.storefront = login.json.user; customerJar.capture; }
  }
  return state.storefront;
}
async function loginStorefront() {
  if (!state.storefront) await ensureStorefrontCustomer();
  if (!state.storefront) return null;
  const r = await req('POST', '/api/auth/customer/login', { body: { email: email('storefront'), password: 'ZZTest123' }, jar: customerJar });
  state.customerToken = customerJar.get('customer_jwt') || state.customerToken;
  return r;
}

// ---------- CUSTOMERS ----------
async function runCustomers() {
  const A = 'customers';
  const { r: cr, body } = await createCustomer('A', P.a);
  const createdOk = record(A, 'create customer ZZ A', 'POST', '/api/users', 201, cr, (j) => Boolean(j?.customer?.id));
  if (createdOk) { state.customerA = cr.json.customer; created.customers.push({ id: cr.json.customer.id, label: 'ZZ Test Customer A', phone: P.a, email: email('a') }); }
  if (createdOk) {
    const id = state.customerA.id;
    record(A, 'duplicate email 409', 'POST', '/api/users', 409, await req('POST', '/api/users', { jar: adminJar, body: { ...body, phone: P.b } }));
    record(A, 'duplicate phone 409', 'POST', '/api/users', 409, await req('POST', '/api/users', { jar: adminJar, body: { ...body, email: email('dup-phone') } }));
    record(A, 'list page/limit', 'GET', '/api/users?page=1&limit=5', 200, await req('GET', '/api/users?page=1&limit=5', { jar: adminJar }),
      (j) => Array.isArray(j?.customers) && j?.pagination ? true : 'missing customers/pagination');
    record(A, 'list search finds ZZ A', 'GET', `/api/users?search=${encodeURIComponent(email('a'))}`, 200, await req('GET', `/api/users?search=${encodeURIComponent(email('a'))}`, { jar: adminJar }),
      (j) => (j?.customers || []).some((c) => Number(c.id) === Number(id)) || 'ZZ A id not in search results');
    record(A, 'list status=active filter', 'GET', '/api/users?status=active&page=1&limit=5', 200, await req('GET', '/api/users?status=active&page=1&limit=5', { jar: adminJar }),
      (j) => (j?.customers || []).every((c) => !c.status || c.status === 'active') || 'non-active row returned');
    record(A, 'list sortBy=name asc', 'GET', '/api/users?sortBy=name&sortDirection=asc&page=1&limit=5', 200, await req('GET', '/api/users?sortBy=name&sortDirection=asc&page=1&limit=5', { jar: adminJar }));
    record(A, 'get by id', 'GET', `/api/users/${id}`, 200, await req('GET', `/api/users/${id}`, { jar: adminJar }), (j) => Number(j?.customer?.id) === Number(id) || 'id mismatch');
    record(A, 'order history (empty ok)', 'GET', `/api/users/${id}/orders`, 200, await req('GET', `/api/users/${id}/orders`, { jar: adminJar }), (j) => Array.isArray(j?.orders) || 'orders not array');
    record(A, 'update customer (name/notes/status)', 'PUT', `/api/users/${id}`, 200, await req('PUT', `/api/users/${id}`, { jar: adminJar, body: { fullName: 'ZZ Test Customer A Updated', email: email('a'), phone: P.a, notes: 'ZZ Test updated', status: 'active', billingAddress: ADDR('ZZ Test Customer A Updated', P.a), shippingAddress: ADDR('ZZ Test Customer A Updated', P.a) } }),
      (j) => j?.customer?.fullName === 'ZZ Test Customer A Updated' || 'name not updated');
  } else {
    for (const n of ['duplicate email 409', 'duplicate phone 409', 'list page/limit', 'list search', 'list status filter', 'list sort', 'get by id', 'order history', 'update customer']) skip(A, n, '-', '-', 'customer create failed');
  }
  record(A, 'get unknown id 404', 'GET', '/api/users/999999999', 404, await req('GET', '/api/users/999999999', { jar: adminJar }));
  record(A, 'get bad id 400', 'GET', '/api/users/abc', 400, await req('GET', '/api/users/abc', { jar: adminJar }));
}

// ---------- ORDERS ----------
function manualPayload(customerId, overrides = {}) {
  const p = state.product;
  return {
    customerId,
    shippingAddress: ADDR('ZZ Test Customer A', P.a),
    billingAddress: ADDR('ZZ Test Customer A', P.a),
    items: [{ productId: p.id, size: state.size || '', quantity: 1 }],
    discount: 0, shipping: 0, tax: 0, status: 'placed', paymentStatus: 'unpaid', paymentMethod: 'other',
    notes: 'ZZ Test manual order', customerNote: 'ZZ Test',
    ...overrides,
  };
}
async function runOrders() {
  const A = 'orders';
  await pickProduct();
  if (!state.product) { skip(A, 'manual create (existing customer)', 'POST', '/api/orders', 'no in-stock product found'); }
  const cust = state.customerA || await ensureCustomerA();
  if (!cust) skip(A, 'setup ZZ customer', 'POST', '/api/users', 'customer create failed');
  let manual = null;
  if (state.product && cust) {
    const r = await req('POST', '/api/orders', { jar: adminJar, body: manualPayload(cust.id) });
    if (record(A, 'manual create (existing customer)', 'POST', '/api/orders', 201, r, (j) => Boolean(j?.order?.id))) {
      manual = r.json.order; state.manualOrder = manual; created.orders.push({ id: manual.id, orderNumber: manual.orderNumber, label: 'ZZ Test manual' });
    }
  }
  // "new customer" manual order: create a fresh ZZ customer first, then order for them.
  if (state.product) {
    const { r: cr } = await createCustomer('B', P.b);
    const okC = record(A, 'create ZZ customer B (for manual)', 'POST', '/api/users', 201, cr, (j) => Boolean(j?.customer?.id));
    if (okC) {
      state.customerB = cr.json.customer; created.customers.push({ id: cr.json.customer.id, label: 'ZZ Test Customer B', phone: P.b, email: email('b') });
      const payloadB = manualPayload(cr.json.customer.id, { shippingAddress: ADDR('ZZ Test Customer B', P.b), billingAddress: ADDR('ZZ Test Customer B', P.b) });
      const r = await req('POST', '/api/orders', { jar: adminJar, body: payloadB });
      if (record(A, 'manual create (new customer B)', 'POST', '/api/orders', 201, r, (j) => Boolean(j?.order?.id))) {
        created.orders.push({ id: r.json.order.id, orderNumber: r.json.order.orderNumber, label: 'ZZ Test manual B' });
        if (!state.manualOrder) { state.manualOrder = r.json.order; }
      }
    } else skip(A, 'manual create (new customer B)', 'POST', '/api/orders', 'customer B create failed');
  }
  if (state.product && cust) {
    // Unknown id AND unknown shipping phone: the service falls back to a
    // normalised-phone match (customer.service.js createManualOrder), so an
    // unknown id with ZZ A's phone would resolve to ZZ A instead of 404.
    const unknownPhone = phone(Number(RUN) + 9);
    record(A, 'manual unknown customer 404', 'POST', '/api/orders', 404, await req('POST', '/api/orders', { jar: adminJar, body: manualPayload(999999999, { shippingAddress: ADDR('ZZ Test Unknown', unknownPhone), billingAddress: ADDR('ZZ Test Unknown', unknownPhone) }) }));
    record(A, 'manual invalid items (empty) 400', 'POST', '/api/orders', 400, await req('POST', '/api/orders', { jar: adminJar, body: manualPayload(cust.id, { items: [] }) }));
    record(A, 'manual invalid product 400', 'POST', '/api/orders', 400, await req('POST', '/api/orders', { jar: adminJar, body: manualPayload(cust.id, { items: [{ productId: 999999999, size: '', quantity: 1 }] }) }));
    record(A, 'manual negative discount 400', 'POST', '/api/orders', 400, await req('POST', '/api/orders', { jar: adminJar, body: manualPayload(cust.id, { discount: -10 }) }));
    const stock = Number(state.product.stockQuantity || 0);
    const overQty = Math.min(99, stock + 10);
    if (overQty > stock) {
      record(A, `manual qty above stock (${overQty}>${stock}) 409`, 'POST', '/api/orders', 409,
        await req('POST', '/api/orders', { jar: adminJar, body: manualPayload(cust.id, { items: [{ productId: state.product.id, size: state.size || '', quantity: overQty }] }) }));
    } else skip(A, 'manual qty above stock', 'POST', '/api/orders', 'product stock too high to exceed within qty<=99');
  }
  // Storefront-style (signed-in customer) + guest create.
  const sf = await loginStorefront();
  if (sf && state.product) {
    if (record('orders', 'storefront customer login', 'POST', '/api/auth/customer/login', 200, sf)) {
      const r = await req('POST', '/api/customer/orders', { jar: customerJar, body: { contactName: 'ZZ Test Storefront', contactPhone: P.c, items: [{ productId: state.product.id, size: state.size || '', quantity: 1 }] } });
      if (record(A, 'storefront create order (signed-in)', 'POST', '/api/customer/orders', 201, r, (j) => Boolean(j?.order?.id))) {
        state.storefrontOrder = r.json.order; created.orders.push({ id: r.json.order.id, orderNumber: r.json.order.orderNumber, label: 'ZZ Test storefront' });
      }
    }
  } else skip(A, 'storefront create order (signed-in)', 'POST', '/api/customer/orders', 'storefront customer unavailable');
  if (state.product) {
    const r = await req('POST', '/api/customer/orders/guest', { body: { fullName: 'ZZ Test Guest', phone: P.guest, email: email('guest'), addressLine: 'ZZ Test Street 1', city: 'Mumbai', state: 'Maharashtra', postalCode: '400001', items: [{ productId: state.product.id, size: state.size || '', quantity: 1 }] } });
    if (record(A, 'guest create order', 'POST', '/api/customer/orders/guest', 201, r, (j) => Boolean(j?.order?.id))) {
      state.guestOrder = r.json.order; created.orders.push({ id: r.json.order.id, orderNumber: r.json.order.orderNumber, label: 'ZZ Test guest' });
    }
  }
  record(A, 'list orders pagination', 'GET', '/api/orders?page=1&limit=5', 200, await req('GET', '/api/orders?page=1&limit=5', { jar: adminJar }), (j) => Array.isArray(j?.orders) || 'orders not array');
  record(A, 'list orders status/paymentStatus filter', 'GET', '/api/orders?status=placed&paymentStatus=unpaid&page=1&limit=5', 200, await req('GET', '/api/orders?status=placed&paymentStatus=unpaid&page=1&limit=5', { jar: adminJar }));
  const target = state.manualOrder || state.storefrontOrder || state.guestOrder;
  if (target) {
    record(A, 'get single order (valid ZZ id)', 'GET', `/api/orders/${target.id}`, 200, await req('GET', `/api/orders/${target.id}`, { jar: adminJar }), (j) => Number(j?.order?.id) === Number(target.id) || 'id mismatch');
    record(A, 'update status -> confirmed', 'PATCH', `/api/orders/${target.id}/status`, 200, await req('PATCH', `/api/orders/${target.id}/status`, { jar: adminJar, body: { status: 'confirmed' } }));
    record(A, 'update paymentStatus -> paid', 'PATCH', `/api/orders/${target.id}/status`, 200, await req('PATCH', `/api/orders/${target.id}/status`, { jar: adminJar, body: { paymentStatus: 'paid' } }));
  } else {
    skip(A, 'get single order (valid ZZ id)', 'GET', '/api/orders/:id', 'no ZZ order was created');
    skip(A, 'update status -> confirmed', 'PATCH', '/api/orders/:id/status', 'no ZZ order was created');
    skip(A, 'update paymentStatus -> paid', 'PATCH', '/api/orders/:id/status', 'no ZZ order was created');
  }
  record(A, 'get unknown order 404', 'GET', '/api/orders/999999999', 404, await req('GET', '/api/orders/999999999', { jar: adminJar }));
  record(A, 'get bad order id 400', 'GET', '/api/orders/abc', 400, await req('GET', '/api/orders/abc', { jar: adminJar }));
  if (target) record(A, 'update invalid status 400', 'PATCH', `/api/orders/${target.id}/status`, 400, await req('PATCH', `/api/orders/${target.id}/status`, { jar: adminJar, body: { status: 'bogus' } }));
}

// ---------- RETURNS ----------
async function runReturns() {
  const A = 'returns';
  record(A, 'list returns', 'GET', '/api/returns?page=1&limit=5', 200, await req('GET', '/api/returns?page=1&limit=5', { jar: adminJar }), (j) => Array.isArray(j?.returns) || 'returns not array');
  record(A, 'list returns status=requested', 'GET', '/api/returns?status=requested', 200, await req('GET', '/api/returns?status=requested', { jar: adminJar }));
  record(A, 'list returns bad status 400', 'GET', '/api/returns?status=bogus', 400, await req('GET', '/api/returns?status=bogus', { jar: adminJar }));
  record(A, 'eligibility unknown order 404', 'GET', '/api/returns/eligibility?orderId=999999999', 404, await req('GET', '/api/returns/eligibility?orderId=999999999', { jar: adminJar }));

  await pickProduct();
  const cust = state.customerA || await ensureCustomerA();
  let delivered = state.manualOrder || state.storefrontOrder || state.guestOrder || null;
  if (!delivered && state.product && cust) {
    // Try to create a delivered ZZ order directly for the return flow.
    const r = await req('POST', '/api/orders', { jar: adminJar, body: manualPayload(cust.id, { status: 'delivered', paymentStatus: 'paid' }) });
    if (record(A, 'create delivered ZZ order (returns prereq)', 'POST', '/api/orders', 201, r, (j) => Boolean(j?.order?.id))) {
      delivered = r.json.order; created.orders.push({ id: delivered.id, orderNumber: delivered.orderNumber, label: 'ZZ Test delivered (returns)' });
    }
  }
  if (delivered && state.product) {
    // Ensure delivered_at is stamped (first stamp wins in code).
    const patch = await req('PATCH', `/api/orders/${delivered.id}/status`, { jar: adminJar, body: { status: 'delivered', deliveredAt: new Date().toISOString() } });
    record(A, 'mark ZZ order delivered', 'PATCH', `/api/orders/${delivered.id}/status`, 200, patch);
    state.deliveredOrder = delivered;
    const elig = await req('GET', `/api/returns/eligibility?orderId=${delivered.id}`, { jar: adminJar });
    record(A, 'eligibility for delivered ZZ order', 'GET', `/api/returns/eligibility?orderId=${delivered.id}`, 200, elig, (j) => j?.eligible === true || `eligible=${j?.eligible} reason=${j?.reason || ''}`);
    // Order item id: from eligibility items if present else delivered.items
    const itemId = elig.json?.items?.[0]?.id || elig.json?.items?.[0]?.orderItemId || delivered.items?.[0]?.id;
    if (!itemId) {
      // Fallback: admin detail read (may itself be the failing endpoint).
      const det = await req('GET', `/api/orders/${delivered.id}`, { jar: adminJar });
      const fallbackId = det.json?.order?.items?.[0]?.id;
      if (!fallbackId) { skip(A, 'create return', 'POST', '/api/returns', 'no orderItemId available (order detail unreadable)'); skipRestReturns(); return; }
      return await returnFlow(delivered.id, fallbackId, det.json.order.items[0].lineTotal);
    }
    return await returnFlow(delivered.id, itemId, elig.json?.items?.[0]?.lineTotal);
  }
  skip(A, 'create delivered ZZ order / eligibility / create return chain', 'POST', '/api/returns', 'no delivered ZZ order could be created');
  skipRestReturns();
}
function skipRestReturns() {
  for (const [n, m, p] of [
    ['get return by id', 'GET', '/api/returns/:id'], ['status requested->approved', 'PATCH', '/api/returns/:id/status'],
    ['status ->pickup_pending', 'PATCH', '/api/returns/:id/status'], ['status ->received+inspected', 'PATCH', '/api/returns/:id/status'],
    ['status ->refund_pending', 'PATCH', '/api/returns/:id/status'], ['record refund', 'POST', '/api/returns/:id/refund'],
    ['get unknown return 404', 'GET', '/api/returns/999999999'],
  ]) skip('returns', n, m, p, 'no ZZ return created');
}
async function returnFlow(orderId, orderItemId, lineTotal) {
  const A = 'returns';
  const cr = await req('POST', '/api/returns', { jar: adminJar, body: { orderId, items: [{ orderItemId, quantity: 1 }], customerReason: 'ZZ Test return (api smoke)', internalNotes: 'ZZ Test', unopenedConfirmed: true } });
  const ok = record(A, 'create return for delivered ZZ order', 'POST', '/api/returns', 201, cr, (j) => Boolean(j?.return?.id));
  if (!ok) { skipRestReturns(); return; }
  const ret = cr.json.return; state.zzReturn = ret;
  created.returns.push({ id: ret.id, returnNumber: ret.returnNumber, label: 'ZZ Test return' });
  record(A, 'get return by id', 'GET', `/api/returns/${ret.id}`, 200, await req('GET', `/api/returns/${ret.id}`, { jar: adminJar }), (j) => Number(j?.return?.id) === Number(ret.id) || 'id mismatch');
  record(A, 'status requested->approved', 'PATCH', `/api/returns/${ret.id}/status`, 200, await req('PATCH', `/api/returns/${ret.id}/status`, { jar: adminJar, body: { status: 'approved' } }));
  record(A, 'status approved->pickup_pending', 'PATCH', `/api/returns/${ret.id}/status`, 200, await req('PATCH', `/api/returns/${ret.id}/status`, { jar: adminJar, body: { status: 'pickup_pending' } }));
  record(A, 'status pickup_pending->received (inspected)', 'PATCH', `/api/returns/${ret.id}/status`, 200, await req('PATCH', `/api/returns/${ret.id}/status`, { jar: adminJar, body: { status: 'received', inspected: true } }));
  record(A, 'status received->refund_pending', 'PATCH', `/api/returns/${ret.id}/status`, 200, await req('PATCH', `/api/returns/${ret.id}/status`, { jar: adminJar, body: { status: 'refund_pending' } }));
  const amount = Math.max(0.01, Math.min(1, Number(lineTotal || ret.items?.[0]?.lineTotal || 1)));
  const refund = await req('POST', `/api/returns/${ret.id}/refund`, { jar: adminJar, body: { amount, method: 'manual', reference: 'ZZ Test refund' } });
  record(A, 'record refund', 'POST', `/api/returns/${ret.id}/refund`, 200, refund, (j) => j?.return?.refund?.amount != null || j?.return?.status === 'refunded' || 'refund not recorded');
  record(A, 'second refund rejected (409/422)', 'POST', `/api/returns/${ret.id}/refund`, [409, 422], await req('POST', `/api/returns/${ret.id}/refund`, { jar: adminJar, body: { amount, method: 'manual', reference: 'ZZ Test refund 2' } }));
  record(A, 'get unknown return 404', 'GET', '/api/returns/999999999', 404, await req('GET', '/api/returns/999999999', { jar: adminJar }));
}

// ---------- REST ----------
async function runRest() {
  const A = 'rest';
  record(A, 'health', 'GET', '/api/health', 200, await req('GET', '/api/health', {}), (j) => j?.status === 'ok' || 'status!=ok');
  record(A, 'health db', 'GET', '/api/health/db', 200, await req('GET', '/api/health/db', {}), (j) => j?.connected === true || 'not connected');
  record(A, 'auth me (admin cookie)', 'GET', '/api/auth/me', 200, await req('GET', '/api/auth/me', { jar: adminJar }), (j) => j?.authenticated === true || 'not authenticated');
  record(A, 'auth me without login 401', 'GET', '/api/auth/me', 401, await req('GET', '/api/auth/me', {}));
  // products
  const lp = await req('GET', '/api/products?page=1&limit=5', {});
  record(A, 'products public list', 'GET', '/api/products?page=1&limit=5', 200, lp, (j) => Array.isArray(j?.products) || 'products not array');
  record(A, 'products admin list', 'GET', '/api/products/admin?page=1&limit=5', 200, await req('GET', '/api/products/admin?page=1&limit=5', { jar: adminJar }));
  const picked = state.product || lp.json?.products?.[0];
  if (picked) record(A, 'product get one (public)', 'GET', `/api/products/${picked.id}`, 200, await req('GET', `/api/products/${picked.id}`, {}), (j) => Number(j?.id) === Number(picked.id) || 'id mismatch');
  else skip(A, 'product get one', 'GET', '/api/products/:id', 'no product available');
  record(A, 'product unknown 404', 'GET', '/api/products/999999999', 404, await req('GET', '/api/products/999999999', {}));
  record(A, 'product bad id 400', 'GET', '/api/products/abc', 400, await req('GET', '/api/products/abc', {}));
  // analytics (range/from-to required by date-range.js)
  record(A, 'analytics summary range=last30', 'GET', '/api/analytics/summary?range=last30', 200, await req('GET', '/api/analytics/summary?range=last30', { jar: adminJar }), (j) => Boolean(j?.current) || 'missing current');
  record(A, 'analytics revenue range=last7', 'GET', '/api/analytics/revenue?range=last7', 200, await req('GET', '/api/analytics/revenue?range=last7', { jar: adminJar }), (j) => Array.isArray(j?.points) || 'points not array');
  record(A, 'analytics summary without range 400', 'GET', '/api/analytics/summary', 400, await req('GET', '/api/analytics/summary', { jar: adminJar }));
  record(A, 'analytics customers range=last30', 'GET', '/api/analytics/customers?range=last30', 200, await req('GET', '/api/analytics/customers?range=last30', { jar: adminJar }));
  record(A, 'analytics products range=last30', 'GET', '/api/analytics/products?range=last30', 200, await req('GET', '/api/analytics/products?range=last30', { jar: adminJar }));
  record(A, 'analytics refunds range=last30', 'GET', '/api/analytics/refunds?range=last30', 200, await req('GET', '/api/analytics/refunds?range=last30', { jar: adminJar }));
  // seo public
  record(A, 'seo public shop', 'GET', '/api/seo/public/shop', 200, await req('GET', '/api/seo/public/shop', {}), (j) => Boolean(j?.seo_title || j?.route_path) || 'empty seo');
  record(A, 'seo public sitemap', 'GET', '/api/seo/public/sitemap', 200, await req('GET', '/api/seo/public/sitemap', {}), (j) => Array.isArray(j?.urls) || 'urls not array');
  record(A, 'seo admin list', 'GET', '/api/seo', 200, await req('GET', '/api/seo', { jar: adminJar }));
  // no-login 401s
  for (const [n, p] of [['users', '/api/users'], ['orders', '/api/orders'], ['returns', '/api/returns'], ['analytics summary', '/api/analytics/summary?range=last30'], ['products admin', '/api/products/admin'], ['seo admin', '/api/seo']]) {
    record('authz', `no-login 401 ${n}`, 'GET', p, 401, await req('GET', p, {}));
  }
  // non-admin (customer JWT presented to admin guard -> 403)
  const sfLogin = await loginStorefront();
  if (sfLogin && state.customerToken) {
    record(A, 'storefront me (customer cookie)', 'GET', '/api/auth/customer/me', 200, await req('GET', '/api/auth/customer/me', { jar: customerJar }));
    record('authz', 'non-admin 403 users', 'GET', '/api/users', 403, await req('GET', '/api/users', { headers: { Cookie: `jwt=${state.customerToken}` } }));
    record('authz', 'non-admin 403 orders', 'GET', '/api/orders', 403, await req('GET', '/api/orders', { headers: { Cookie: `jwt=${state.customerToken}` } }));
    record(A, 'customer own orders list', 'GET', '/api/customer/orders', 200, await req('GET', '/api/customer/orders', { jar: customerJar }));
  } else {
    skip('authz', 'non-admin 403 users', 'GET', '/api/users', 'could not create/login ZZ storefront customer');
    skip('authz', 'non-admin 403 orders', 'GET', '/api/orders', 'could not create/login ZZ storefront customer');
    skip(A, 'customer own orders list', 'GET', '/api/customer/orders', 'storefront customer unavailable');
  }
}

// ---------- cleanup ----------
async function cleanup() {
  const notes = [];
  for (const o of created.orders) {
    const r = await req('PATCH', `/api/orders/${o.id}/status`, { jar: adminJar, body: { status: 'cancelled' } });
    notes.push(`order ${o.id} (${o.orderNumber || '?'}) cancel attempt -> ${r.status}`);
  }
  for (const c of created.customers) {
    // Deactivate via admin update; full payload required by validator.
    const r = await req('PUT', `/api/users/${c.id}`, { jar: adminJar, body: { fullName: c.label, email: c.email || '', phone: c.phone, status: 'inactive', notes: 'ZZ Test deactivated by api-smoke' } });
    notes.push(`customer ${c.id} (${c.label}) deactivate attempt -> ${r.status}`);
  }
  return notes;
}

// ---------- main ----------
console.log(`api-smoke base=${BASE_URL} host=${host} area=${AREA} run=${RUN}`);
const loginOk = await loginAdmin();
if (loginOk) {
  if (want('customers')) await runCustomers();
  if (want('orders')) await runOrders();
  if (want('returns')) await runReturns();
  if (want('rest')) await runRest();
} else {
  console.log('Admin login failed; remaining admin tests skipped.');
}
const cleanupNotes = loginOk ? await cleanup() : [];
for (const n of cleanupNotes) console.log(`CLEANUP ${n}`);

// Optional backend-log matching for FAILs.
let logLines = [];
if (LOG_FILE) {
  try { logLines = fs.readFileSync(LOG_FILE, 'utf8').split(/\r?\n/); } catch { logLines = []; }
}
const zzIds = [...created.customers.map((c) => String(c.id)), ...created.orders.map((o) => String(o.id)), ...created.orders.map((o) => o.orderNumber || ''), ...created.returns.map((r) => String(r.id)), ...created.returns.map((r) => r.returnNumber || '')].filter(Boolean);
for (const r of results) {
  if (r.verdict !== 'FAIL') continue;
  const hit = logLines.find((l) => zzIds.some((id) => id && l.includes(id)) && /ERROR|errorMessage/.test(l));
  r.logLine = hit ? redact(hit) : (LOG_FILE ? 'no matching line in --log-file' : 'backend log unavailable (no --log-file)');
  console.log(`FAILDETAIL [${r.area}] ${r.method} ${r.path} status=${r.status} expect=${r.expect} error=${r.err || '-'} why=${r.why || '-'} log=${r.logLine}`);
}

console.log('\nSUMMARY');
const areas = [...new Set(results.map((r) => r.area))];
let anyFail = false;
for (const a of areas) {
  const rs = results.filter((r) => r.area === a);
  const p = rs.filter((r) => r.verdict === 'PASS').length;
  const f = rs.filter((r) => r.verdict === 'FAIL').length;
  const s = rs.filter((r) => r.verdict === 'SKIP').length;
  if (f) anyFail = true;
  console.log(`${a}: PASS=${p} FAIL=${f} SKIP=${s}`);
}
console.log(`ZZ created customers: ${created.customers.map((c) => `${c.id} (${c.label}, ${c.phone})`).join('; ') || 'none'}`);
console.log(`ZZ created orders: ${created.orders.map((o) => `${o.id} (${o.orderNumber || '?'}, ${o.label})`).join('; ') || 'none'}`);
console.log(`ZZ created returns: ${created.returns.map((r) => `${r.id} (${r.returnNumber || '?'})`).join('; ') || 'none'}`);
if (state.product) console.log(`Product used: ${state.product.id} stockAtPick=${state.product.stockQuantity} size=${JSON.stringify(state.size)}`);
process.exit(anyFail ? 1 : 0);
