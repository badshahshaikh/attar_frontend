
import { config, normalizeOrigin, compileCorsOriginPattern } from './env.js';
import AppError from '../core/errors/AppError.js';
import database from '../infrastructure/database/postgres-database.js';
import cors from 'cors';

function createCorsRejection(normalizedOrigin) {
    const error = new AppError('Origin is not allowed by CORS', 403, 'CORS_ORIGIN_NOT_ALLOWED');
    error.origin = normalizedOrigin;
    return error;
}

function toPatternRegex(pattern) {
    if (pattern instanceof RegExp) return pattern;
    if (pattern && typeof pattern === 'object' && pattern.regex instanceof RegExp) return pattern.regex;
    return compileCorsOriginPattern(pattern);
}

// Verified, active store domain lookup (P0-09). The app role / resolver cache
// is not reused here; a short in-process positive/negative cache keeps this
// off the hot path. Username/host only — never logged with credentials.
async function lookupStoreDomainFromDb(hostname, storeId) {
    const result = await database.query(
        `SELECT 1
           FROM public.store_domains sd
           JOIN public.stores s ON s.id = sd.store_id
          WHERE LOWER(sd.host) = $1
            AND sd.verified_at IS NOT NULL
            AND s.status = 'active'
            AND ($2::bigint IS NULL OR sd.store_id = $2)
          LIMIT 1`,
        [hostname, storeId ?? null]
    );
    return result.rows.length > 0;
}

function createCorsOriginHandler({
    allowedOrigins = [],
    allowedOriginPatterns = [],
    tenantMode = config.tenant.mode,
    lookupStoreDomain = lookupStoreDomainFromDb,
    storeId = null,
    getStoreId = null,
    onReject = null,
    now = Date.now,
    cacheTtlMs = 60_000,
    rejectLogWindowMs = 60_000,
    decisionCache = new Map(),
    lastRejectionLog = new Map(),
} = {}) {
    const exactOrigins = new Set(allowedOrigins.map(normalizeOrigin).filter(Boolean));
    const patternRegexes = allowedOriginPatterns.map(toPatternRegex);

    // The [CORS_REJECTED] warn itself is owned by the central error handler
    // (already rate-limited per origin). onReject is an observability hook
    // for tests/future sinks and is throttled the same way; by default the
    // handler stays quiet so requests are logged exactly once.
    function logRejectionOnce(normalizedOrigin) {
        if (!onReject) return;
        // Hostname only (no path/query/credentials).
        let hostname = normalizedOrigin;
        try { hostname = new URL(normalizedOrigin).hostname.toLowerCase(); } catch { /* keep raw */ }
        const at = now();
        const last = lastRejectionLog.get(hostname) ?? -Infinity;
        if (at - last < rejectLogWindowMs) return;
        lastRejectionLog.set(hostname, at);
        onReject(hostname);
    }

    return (origin, callback) => {
        void (async () => {
            try {
                if (!origin) return callback(null, true);
                const normalizedOrigin = normalizeOrigin(origin);
                if (exactOrigins.has(normalizedOrigin)) return callback(null, normalizedOrigin);
                if (patternRegexes.some((regex) => regex.test(normalizedOrigin))) {
                    return callback(null, normalizedOrigin);
                }

                // Dynamic tenant domains (P0-09): only with TENANT_MODE=on.
                // Flag off keeps the exact legacy static-only behaviour.
                if (tenantMode === 'on') {
                    let hostname = null;
                    try { hostname = new URL(normalizedOrigin).hostname.toLowerCase(); } catch { hostname = null; }
                    if (hostname && hostname !== '*') {
                        const resolvedStoreId = getStoreId ? getStoreId() : storeId;
                        const cacheKey = `${hostname}:${resolvedStoreId ?? 'any'}`;
                        const cached = decisionCache.get(cacheKey);
                        let allowed;
                        if (cached && cached.expiresAt > now()) {
                            allowed = cached.allowed;
                        } else {
                            allowed = await lookupStoreDomain(hostname, resolvedStoreId ?? null);
                            decisionCache.set(cacheKey, { allowed, expiresAt: now() + cacheTtlMs });
                        }
                        if (allowed) return callback(null, normalizedOrigin);
                    }
                    logRejectionOnce(normalizedOrigin);
                    return callback(createCorsRejection(normalizedOrigin));
                }

                logRejectionOnce(normalizedOrigin);
                return callback(createCorsRejection(normalizedOrigin));
            } catch (error) {
                return callback(error);
            }
        })();
    };
}

function createCorsOptions({ allowedOrigins = config.cors.allowedOrigins, allowedOriginPatterns = config.cors.allowedOriginPatterns } = {}) {
    return {
        origin: createCorsOriginHandler({ allowedOrigins, allowedOriginPatterns }),
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Store-Host'],
        credentials: true,
    };
}

const corsOptions = createCorsOptions();

// Per-request CORS (P0-09): static allowlist always; verified store domains
// added only when TENANT_MODE=on, scoped to the resolved store (req.store,
// set by resolve-tenant which app.js mounts before CORS). Never "*".
function createTenantCorsMiddleware(options = {}) {
    const sharedCache = new Map();
    const sharedRejectionLog = new Map();
    return (req, res, next) => {
        const handler = createCorsOriginHandler({
            // Static allowlist from env config by default (P0-09 regression:
            // omitting these defaulted the handler to an empty allowlist
            // and rejected every cross-origin request in production).
            allowedOrigins: config.cors.allowedOrigins,
            allowedOriginPatterns: config.cors.allowedOriginPatterns,
            ...options,
            decisionCache: sharedCache,
            lastRejectionLog: sharedRejectionLog,
            getStoreId: () => req.store?.id ?? null,
        });
        return cors({
            origin: handler,
            methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
            allowedHeaders: ['Content-Type', 'Authorization', 'X-Store-Host'],
            credentials: true,
        })(req, res, next);
    };
}

export { corsOptions, createCorsOptions, createCorsOriginHandler, createCorsRejection, createTenantCorsMiddleware, lookupStoreDomainFromDb };
