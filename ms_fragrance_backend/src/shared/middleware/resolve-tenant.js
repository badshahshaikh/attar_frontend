import database from '../../infrastructure/database/postgres-database.js';
import { config } from '../../config/env.js';
import { runWithStore } from '../database/tenant-context.js';
import { logger } from '../logging/logger.js';

// Tenant resolution (P0-03). Mounted in app.js BEFORE cors()/cookieParser()
// so later steps (dynamic CORS in P0-09) can read req.store.
//
//   TENANT_MODE=off (default): every request resolves to the fallback store
//     (store 1, MS Fragrance) and no domain lookup happens — behaviour is
//     identical to before this step.
//   TENANT_MODE=on: the store is matched against store_domains by, in order,
//     Origin hostname, Host hostname, then X-Store-Host header. Origin comes
//     first because the API is cross-origin: Host alone is always the API
//     domain, while Origin is the storefront domain. localhost/127.0.0.1
//     (local dev) resolves to the fallback store. Unknown domains get a
//     404 STORE_NOT_FOUND.
//
// Webhook and health paths are exempt from domain resolution (Razorpay sends
// no Origin and must never 404 on tenant resolution — see P0-09) and simply
// receive the fallback store; P0-09 re-checks the order's store_id there.

const EXEMPT_PREFIXES = ['/api/webhooks', '/api/health'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

function hostnameFrom(value) {
    if (!value || typeof value !== 'string') return null;
    const trimmed = value.trim().toLowerCase();
    if (!trimmed || trimmed === 'null') return null;
    try {
        // Origin values are URLs ('https://shop.example.com:443'); Host and
        // X-Store-Host values are bare host[:port]. Parsing with a scheme
        // prefix handles both.
        const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
        const host = new URL(withScheme).hostname;
        return host ? host.toLowerCase() : null;
    } catch {
        return null;
    }
}

function candidateHosts(req) {
    const headers = req.headers || {};
    const seen = new Set();
    const hosts = [];
    for (const raw of [headers.origin, headers.host, headers['x-store-host']]) {
        const host = hostnameFrom(raw);
        if (host && !seen.has(host)) {
            seen.add(host);
            hosts.push(host);
        }
    }
    return hosts;
}

async function lookupStoreByHostFromDb(host) {
    const result = await database.query(
        `SELECT s.id, s.slug, s.name, s.status, sd.host,
                s.order_prefix, s.return_prefix, s.invoice_prefix,
                (SELECT sd2.host FROM public.store_domains sd2
                  WHERE sd2.store_id = s.id AND sd2.verified_at IS NOT NULL
                  ORDER BY sd2.is_primary DESC, sd2.id ASC LIMIT 1) AS primary_host
           FROM public.store_domains sd
           JOIN public.stores s ON s.id = sd.store_id
          WHERE LOWER(sd.host) = $1 AND s.status = 'active'
          LIMIT 1`,
        [host]
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
        id: Number(row.id),
        slug: row.slug,
        name: row.name,
        status: row.status,
        host: row.host,
        primaryHost: row.primary_host || row.host,
        order_prefix: row.order_prefix,
        return_prefix: row.return_prefix,
        invoice_prefix: row.invoice_prefix,
    };
}

function createResolveTenantMiddleware({
    mode = config.tenant.mode,
    fallbackStoreId = config.tenant.fallbackStoreId,
    lookupStoreByHost = lookupStoreByHostFromDb,
    cacheTtlMs = 60_000,
    now = Date.now,
} = {}) {
    const tenantOn = mode === 'on';
    const fallbackStore = Object.freeze({
        id: Number(fallbackStoreId) || 1,
        slug: 'ms-fragrance',
        name: 'MS Fragrance',
        primaryHost: null,
        order_prefix: 'MSF',
        return_prefix: 'RMA',
        invoice_prefix: 'INV',
    });
    const cache = new Map();

    async function lookup(host) {
        const cached = cache.get(host);
        if (cached && cached.expiresAt > now()) return cached.store;
        const store = await lookupStoreByHost(host);
        cache.set(host, { store, expiresAt: now() + cacheTtlMs });
        return store;
    }

    return async function resolveTenant(req, res, next) {
        const path = req.path || '';
        const exempt = EXEMPT_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));

        if (!tenantOn || exempt) {
            req.store = fallbackStore;
            return runWithStore(fallbackStore, () => next());
        }

        const hosts = candidateHosts(req);
        if (hosts.length === 0 || hosts.every((host) => LOCAL_HOSTS.has(host))) {
            req.store = fallbackStore;
            return runWithStore(fallbackStore, () => next());
        }

        try {
            for (const host of hosts) {
                if (LOCAL_HOSTS.has(host)) continue;
                const store = await lookup(host);
                if (store) {
                    req.store = store;
                    return runWithStore(store, () => next());
                }
            }
        } catch (error) {
            logger.error('[TENANT_RESOLVE_ERROR]', { errorMessage: error.message });
            return res.status(503).json({ success: false, message: 'Store resolution is temporarily unavailable' });
        }

        return res.status(404).json({
            success: false,
            code: 'STORE_NOT_FOUND',
            message: 'Store not found for this domain',
        });
    };
}

const resolveTenant = createResolveTenantMiddleware();

export { createResolveTenantMiddleware, resolveTenant, hostnameFrom, candidateHosts };
export default resolveTenant;
