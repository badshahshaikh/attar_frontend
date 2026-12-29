import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const environment = process.env.NODE_ENV || 'development';
const isProduction = environment === 'production';
const isVercel = Boolean(process.env.VERCEL);

function normalizeOrigin(origin) {
    const raw = String(origin || '').trim().toLowerCase().replace(/\/+$/, '');
    if (!raw) return '';

    try {
        const parsed = new URL(raw);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return raw;
        const isDefaultPort =
            (parsed.protocol === 'https:' && parsed.port === '443') ||
            (parsed.protocol === 'http:' && parsed.port === '80');
        const port = parsed.port && !isDefaultPort ? `:${parsed.port}` : '';
        return `${parsed.protocol}//${parsed.hostname}${port}`;
    } catch {
        return raw;
    }
}

function escapeRegExpChar(char) {
    return /[.*+?^${}()|[\]\\]/.test(char) ? `\\${char}` : char;
}

function compileCorsOriginPattern(entry) {
    const fail = (reason) => {
        throw new Error(`Invalid CORS_ALLOWED_ORIGIN_PATTERNS entry "${entry}": ${reason}`);
    };
    const raw = String(entry || '').trim().toLowerCase().replace(/\/+$/, '');

    if (!raw.startsWith('https://')) fail('must use https:// (http patterns are not allowed)');
    const host = raw.slice('https://'.length);
    if (!host || /[\s/:@?#[\]]/.test(host)) {
        fail('must be a hostname only (no path, port, credentials or query)');
    }
    if (!/^[a-z0-9.*-]+$/.test(host)) fail('contains invalid characters');

    const starCount = host.split('*').length - 1;
    if (starCount !== 1) fail('must contain exactly one "*" wildcard for a single DNS label');

    const labels = host.split('.');
    if (!labels[0].includes('*')) fail('wildcard must be in the first DNS label');
    if (labels.length < 3) fail('must contain a team suffix after the wildcard (too broad)');

    const suffixAfterStar = host.slice(host.indexOf('*') + 1);
    if (!suffixAfterStar.includes('.')) fail('must contain a suffix after "*" (no team suffix)');
    const firstLabelSuffix = suffixAfterStar.split('.')[0];
    const hasTeamSuffixInFirstLabel = /[a-z0-9]/.test(firstLabelSuffix);
    if (!hasTeamSuffixInFirstLabel && labels.length < 4) {
        fail('must contain a team suffix after "*" (bare "*.<domain>" patterns are not allowed)');
    }

    const source = `^https://${host.split('').map((char) => (char === '*' ? '[a-z0-9-]+' : escapeRegExpChar(char))).join('')}$`;
    return new RegExp(source);
}

function parseCorsOriginPatterns(value) {
    const entries = String(value || '').split(',').map((entry) => entry.trim()).filter(Boolean);
    return Object.freeze(entries.map((entry) => compileCorsOriginPattern(entry)));
}

function parseInteger(value, fallback, { min = 0 } = {}) {
    if (value === undefined || value === null || String(value).trim() === '') {
        return fallback;
    }

    const parsed = Number.parseInt(String(value).trim(), 10);

    return Number.isInteger(parsed) && parsed >= min ? parsed : fallback;
}

const developmentOrigins = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:5000',
    'http://localhost:4173',
];

const configuredOrigins = [
    // Local dev origins stay allowed in production too, so a developer's
    // localhost frontend can call the production API without a CORS 403.
    // (Previously gated to non-production, which rejected any
    // http://localhost:5173 origin against the deployed backend.)
    ...developmentOrigins,
    ...(isProduction
        ? [
            'https://attar-frontend-tau.vercel.app',
            'https://msfragrance.in',
            'https://www.msfragrance.in',
        ]
        : []),
    ...(process.env.CORS_ORIGINS || '').split(','),
    process.env.FRONTEND_URL,
];

const allowedOrigins = [...new Set(configuredOrigins.map(normalizeOrigin).filter(Boolean))];
const allowedOriginPatterns = parseCorsOriginPatterns(process.env.CORS_ALLOWED_ORIGIN_PATTERNS || '');

const config = Object.freeze({
    environment,
    isProduction,
    port: process.env.PORT || 5000,
    database: Object.freeze({
        url: process.env.DATABASE_URL,
        // Owner URL stays DATABASE_URL (scripts/migrations). DATABASE_APP_URL
        // is the msf_app pooler URL, used only when TENANT_MODE=on (MT3-12).
        appUrl: process.env.DATABASE_APP_URL || '',
        ssl: isProduction ? { rejectUnauthorized: false } : false,
        // Serverless: one instance can create several concurrent requests.
        // Keep each instance's pool tiny so many warm instances do not exhaust
        // the database/pooler connection budget. Use DB_POOL_MAX to override.
        max: parseInteger(process.env.DB_POOL_MAX, isVercel ? 2 : 10, { min: 1 }),
        idleTimeoutMillis: 10000,
        connectionTimeoutMillis: 8000,
        allowExitOnIdle: true,
    }),
    analytics: Object.freeze({
        // Per-process, in-memory cache for successful analytics responses.
        // 0 disables caching. Serverless instances each keep their own cache.
        cacheTtlSeconds: parseInteger(process.env.ANALYTICS_CACHE_TTL_SECONDS, 60),
    }),
    cors: Object.freeze({ allowedOrigins, allowedOriginPatterns }),
    // Multi-tenancy (P0-03): TENANT_MODE=off (default) resolves every request
    // to the fallback store (store 1) with no domain lookup — behaviour is
    // unchanged. TENANT_MODE=on enables Host/Origin domain resolution.
    tenant: Object.freeze({
        mode: process.env.TENANT_MODE === 'on' ? 'on' : 'off',
        fallbackStoreId: parseInteger(process.env.TENANT_FALLBACK_STORE_ID, 1, { min: 1 }),
        // MT3-12: RLS path active only when flag on AND app URL present;
        // otherwise every code path is byte-identical to pre-MT3-12.
        rlsActive: process.env.TENANT_MODE === 'on' && Boolean(process.env.DATABASE_APP_URL),
    }),
    auth: Object.freeze({
        jwtSecret: process.env.JWT_SECRET,
        jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
        customerJwtExpiresIn: process.env.CUSTOMER_JWT_EXPIRES_IN || '30d',
        backendServiceKey: process.env.BACKEND_SERVICE_KEY,
        cookie: Object.freeze({
            name: 'jwt',
            httpOnly: true,
            secure: isProduction,
            sameSite: isProduction ? 'None' : 'Lax',
            maxAge: 7 * 24 * 60 * 60 * 1000,
        }),
        // Customer sessions live in a separate cookie so signing into the
        // storefront never overwrites an admin session, and vice versa.
        customerCookie: Object.freeze({
            name: 'customer_jwt',
            httpOnly: true,
            secure: isProduction,
            sameSite: isProduction ? 'None' : 'Lax',
            maxAge: 30 * 24 * 60 * 60 * 1000,
        }),
    }),
    storage: Object.freeze({
        url: process.env.SUPABASE_URL,
        serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
        bucket: process.env.SUPABASE_STORAGE_BUCKET || 'product-images',
    }),
    razorpay: Object.freeze({
        keyId: process.env.RAZORPAY_KEY_ID || '',
        keySecret: process.env.RAZORPAY_KEY_SECRET || '',
        webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
    }),
    uploads: Object.freeze({
        directory: path.resolve(
            process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads')
        ),
    }),
});

export { config, normalizeOrigin, compileCorsOriginPattern, parseCorsOriginPatterns };