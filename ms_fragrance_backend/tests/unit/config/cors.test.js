import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import cors from 'cors';

import {
    normalizeOrigin,
    compileCorsOriginPattern,
    parseCorsOriginPatterns,
} from '../../../src/config/env.js';
import {
    createCorsOptions,
    createCorsOriginHandler,
    createCorsRejection,
} from '../../../src/config/cors.js';
import { errorHandler, resetCorsRejectedLog } from '../../../src/shared/errors/error-handler.js';

const PREVIEW_PATTERN = 'https://attar-frontend-*-officialbadshahyou2-5434s-projects.vercel.app';
const PREVIEW_ORIGIN = 'https://attar-frontend-abc123xyz-officialbadshahyou2-5434s-projects.vercel.app';

function callOrigin(handler, origin) {
    return new Promise((resolve) => {
        handler(origin, (error, value) => resolve({ error, value }));
    });
}

function fakeResponse() {
    const res = {
        statusCode: null,
        body: null,
        status(code) { res.statusCode = code; return res; },
        json(payload) { res.body = payload; return res; },
    };
    return res;
}

async function withCapturedLogs(run) {
    const warns = [];
    const errors = [];
    const originalWarn = console.warn;
    const originalError = console.error;
    console.warn = (...args) => warns.push(args);
    console.error = (...args) => errors.push(args);
    try {
        return await run({ warns, errors });
    } finally {
        console.warn = originalWarn;
        console.error = originalError;
    }
}

async function withServer(corsOptions, run) {
    const app = express();
    const state = { hits: 0 };
    app.use(cors(corsOptions));
    app.get('/api/ping', (req, res) => {
        state.hits += 1;
        res.json({ ok: true });
    });
    app.use(errorHandler);

    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
        await run(base, state);
    } finally {
        server.closeAllConnections?.();
        await new Promise((resolve) => server.close(resolve));
    }
}

const integrationOptions = () => createCorsOptions({
    allowedOrigins: [
        'https://attar-frontend-tau.vercel.app',
        'https://msfragrance.in',
        'https://www.msfragrance.in',
        'http://localhost:5173',
    ],
    allowedOriginPatterns: [PREVIEW_PATTERN],
});

// ---- normalization --------------------------------------------------------

test('normalizeOrigin lowercases, strips trailing slash and default ports', () => {
    assert.equal(normalizeOrigin('  HTTPS://WWW.MSFragrance.IN:443/  '), 'https://www.msfragrance.in');
    assert.equal(normalizeOrigin('http://Example.com:80///'), 'http://example.com');
    assert.equal(normalizeOrigin('http://localhost:5173/'), 'http://localhost:5173');
    assert.equal(normalizeOrigin('https://example.com:8443'), 'https://example.com:8443');
    assert.equal(normalizeOrigin(''), '');
    assert.equal(normalizeOrigin(undefined), '');
});

test('allowed list entries are normalised the same way as request origins', async () => {
    const handler = createCorsOriginHandler({ allowedOrigins: ['HTTPS://WWW.MSFragrance.IN:443/'] });
    const { error, value } = await callOrigin(handler, 'https://www.msfragrance.in');
    assert.equal(error, null);
    assert.equal(value, 'https://www.msfragrance.in');
});

// ---- exact-origin handler ---------------------------------------------------

test('apex and www origins both stay allowed', async () => {
    const handler = createCorsOriginHandler({
        allowedOrigins: ['https://msfragrance.in', 'https://www.msfragrance.in'],
    });
    for (const origin of ['https://msfragrance.in', 'https://www.msfragrance.in']) {
        const { error, value } = await callOrigin(handler, origin);
        assert.equal(error, null);
        assert.equal(value, origin);
    }
});

test('requests without an Origin header are allowed (true)', async () => {
    const handler = createCorsOriginHandler({ allowedOrigins: ['https://www.msfragrance.in'] });
    for (const origin of [undefined, null, '']) {
        const { error, value } = await callOrigin(handler, origin);
        assert.equal(error, null);
        assert.equal(value, true);
    }
});

test('disallowed origin yields a typed 403 CORS_ORIGIN_NOT_ALLOWED error, not (null, false)', async () => {
    const handler = createCorsOriginHandler({ allowedOrigins: ['https://www.msfragrance.in'] });
    const { error, value } = await callOrigin(handler, 'https://evil.example.com');
    assert.equal(value, undefined);
    assert.equal(error.code, 'CORS_ORIGIN_NOT_ALLOWED');
    assert.equal(error.statusCode, 403);
    assert.equal(error.message, 'Origin is not allowed by CORS');
    assert.equal(error.origin, 'https://evil.example.com');
});

test('error handler answers CORS rejection with 403 and one rate-limited [CORS_REJECTED] warn line', async () => {
    resetCorsRejectedLog();
    await withCapturedLogs(async ({ warns, errors }) => {
        const req = { method: 'GET', originalUrl: '/api/ping?x=1', headers: { origin: 'https://evil.example.com' } };
        for (let i = 0; i < 2; i += 1) {
            const res = fakeResponse();
            errorHandler(createCorsRejection('https://evil.example.com'), req, res, () => {});
            assert.equal(res.statusCode, 403);
            assert.deepEqual(res.body, { error: 'Origin is not allowed by CORS' });
            assert.equal(JSON.stringify(res.body).includes('stack'), false);
        }
        assert.equal(warns.length, 1);
        assert.equal(warns[0][0], '[CORS_REJECTED]');
        assert.deepEqual(warns[0][1], { origin: 'https://evil.example.com', method: 'GET', path: '/api/ping' });
        assert.equal(errors.length, 0);
    });
});

// ---- origin patterns --------------------------------------------------------

test('preview pattern compiles to an anchored single-label regex and matches a real preview URL', async () => {
    const regex = compileCorsOriginPattern(PREVIEW_PATTERN);
    assert.ok(regex.source.startsWith('^https:'));
    assert.ok(regex.source.includes('[a-z0-9-]+'));
    assert.ok(regex.source.endsWith('$'));
    assert.equal(regex.test(PREVIEW_ORIGIN), true);
    assert.equal(regex.test('https://attar-frontend-abc123xyz-otherteam-9999-projects.vercel.app'), false);
    // "*" must not span a dot (single DNS label only).
    assert.equal(regex.test('https://attar-frontend-a.b-officialbadshahyou2-5434s-projects.vercel.app'), false);
    assert.equal(regex.test(`${PREVIEW_ORIGIN}.evil.example.com`), false);
    assert.equal(regex.test(`http://${PREVIEW_ORIGIN.slice('https://'.length)}`), false);

    const handler = createCorsOriginHandler({ allowedOriginPatterns: [PREVIEW_PATTERN] });
    const { error, value } = await callOrigin(handler, PREVIEW_ORIGIN);
    assert.equal(error, null);
    assert.equal(value, PREVIEW_ORIGIN);
});

test('too-broad or malformed patterns are rejected at parse/startup time', () => {
    const invalid = [
        'https://*.vercel.app',
        'https://*.example.com',
        'http://attar-frontend-*-officialbadshahyou2-5434s-projects.vercel.app',
        'https://attar-frontend-*',
        'https://attar-*.vercel.app',
        'https://attar-frontend-**-officialbadshahyou2-5434s-projects.vercel.app',
        'https://attar-frontend-*-officialbadshahyou2-5434s-projects.vercel.app:8443',
        'https://attar-frontend-*-officialbadshahyou2-5434s-projects.vercel.app/path',
        'https://foo.*.team.vercel.app',
        '*',
    ];
    for (const entry of invalid) {
        assert.throws(() => compileCorsOriginPattern(entry), /CORS_ALLOWED_ORIGIN_PATTERNS/, entry);
        assert.throws(() => parseCorsOriginPatterns(entry), /CORS_ALLOWED_ORIGIN_PATTERNS/, entry);
    }
});

test('parseCorsOriginPatterns trims entries, strips trailing slashes, and defaults to empty', () => {
    assert.deepEqual(parseCorsOriginPatterns(''), []);
    assert.deepEqual(parseCorsOriginPatterns(undefined), []);
    assert.deepEqual(parseCorsOriginPatterns('  ,  '), []);
    const parsed = parseCorsOriginPatterns(` ${PREVIEW_PATTERN}/ `);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].test(PREVIEW_ORIGIN), true);
    assert.equal(parsed[0].test('https://www.msfragrance.in'), false);
});

test('a bad CORS_ALLOWED_ORIGIN_PATTERNS value fails env module startup', async () => {
    process.env.CORS_ALLOWED_ORIGIN_PATTERNS = 'https://*.vercel.app';
    try {
        await assert.rejects(
            import(`../../../src/config/env.js?cors1startup=${Date.now()}`),
            /Invalid CORS_ALLOWED_ORIGIN_PATTERNS/,
        );
    } finally {
        delete process.env.CORS_ALLOWED_ORIGIN_PATTERNS;
    }
});

// ---- HTTP integration (cors package + error handler, as mounted in app.js) --

test('allowed exact origins (www and apex) get ACAO + credentials on actual requests', async () => {
    await withServer(integrationOptions(), async (base) => {
        for (const origin of ['https://www.msfragrance.in', 'https://msfragrance.in']) {
            const res = await fetch(`${base}/api/ping`, { headers: { Origin: origin } });
            assert.equal(res.status, 200);
            assert.equal(res.headers.get('access-control-allow-origin'), origin);
            assert.equal(res.headers.get('access-control-allow-credentials'), 'true');
            assert.deepEqual(await res.json(), { ok: true });
        }
    });
});

test('requests without an Origin header behave as before (reach the route)', async () => {
    await withServer(integrationOptions(), async (base, state) => {
        const res = await fetch(`${base}/api/ping`);
        assert.equal(res.status, 200);
        assert.deepEqual(await res.json(), { ok: true });
        assert.equal(state.hits, 1);
    });
});

test('disallowed origin: clean 403, no ACAO, no stack, route not reached, one rate-limited warn', async () => {
    resetCorsRejectedLog();
    await withServer(integrationOptions(), async (base, state) => {
        await withCapturedLogs(async ({ warns, errors }) => {
            const first = await fetch(`${base}/api/ping?secret=query`, {
                headers: { Origin: 'https://evil.example.com', Cookie: 'jwt=should-never-be-logged' },
            });
            const firstText = await first.text();
            assert.equal(first.status, 403);
            assert.equal(first.headers.get('access-control-allow-origin'), null);
            assert.deepEqual(JSON.parse(firstText), { error: 'Origin is not allowed by CORS' });
            assert.equal(firstText.includes('stack'), false);
            assert.equal(state.hits, 0);

            const second = await fetch(`${base}/api/ping`, { headers: { Origin: 'https://evil.example.com' } });
            assert.equal(second.status, 403);
            await second.text();

            const other = await fetch(`${base}/api/ping`, { headers: { Origin: 'https://other-evil.example.com' } });
            assert.equal(other.status, 403);
            await other.text();

            const warnText = warns.map((args) => args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
            assert.equal(warns.length, 2);
            assert.ok(warnText[0].includes('[CORS_REJECTED]'));
            assert.ok(warnText[0].includes('https://evil.example.com'));
            assert.ok(warnText[0].includes('GET'));
            assert.ok(warnText[0].includes('/api/ping'));
            assert.equal(warnText[0].includes('should-never-be-logged'), false);
            assert.equal(warnText[0].includes('secret=query'), false);
            assert.equal(errors.map((a) => String(a[0])).join(' ').includes('[UNHANDLED_ERROR]'), false);
            assert.equal(state.hits, 0);
        });
    });
});

test('preflight from an allowed origin gets 204 with ACAO; from a disallowed origin a clean 403 without ACAO', async () => {
    resetCorsRejectedLog();
    await withServer(integrationOptions(), async (base) => {
        const allowed = await fetch(`${base}/api/ping`, {
            method: 'OPTIONS',
            headers: {
                Origin: 'https://www.msfragrance.in',
                'Access-Control-Request-Method': 'GET',
                'Access-Control-Request-Headers': 'content-type',
            },
        });
        assert.equal(allowed.status, 204);
        assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://www.msfragrance.in');
        assert.equal(allowed.headers.get('access-control-allow-credentials'), 'true');
        assert.ok((allowed.headers.get('access-control-allow-methods') || '').includes('GET'));
        await allowed.text();

        await withCapturedLogs(async ({ warns, errors }) => {
            const denied = await fetch(`${base}/api/ping`, {
                method: 'OPTIONS',
                headers: {
                    Origin: 'https://evil.example.com',
                    'Access-Control-Request-Method': 'GET',
                },
            });
            const deniedText = await denied.text();
            assert.equal(denied.status, 403);
            assert.equal(denied.headers.get('access-control-allow-origin'), null);
            assert.deepEqual(JSON.parse(deniedText), { error: 'Origin is not allowed by CORS' });
            assert.equal(deniedText.includes('stack'), false);
            assert.equal(warns.length, 1);
            assert.equal(warns[0][0], '[CORS_REJECTED]');
            assert.equal(warns[0][1].method, 'OPTIONS');
            assert.equal(errors.map((a) => String(a[0])).join(' ').includes('[UNHANDLED_ERROR]'), false);
        });
    });
});

test('pattern-matched preview origin gets ACAO on actual requests and preflight', async () => {
    await withServer(integrationOptions(), async (base) => {
        const actual = await fetch(`${base}/api/ping`, { headers: { Origin: PREVIEW_ORIGIN } });
        assert.equal(actual.status, 200);
        assert.equal(actual.headers.get('access-control-allow-origin'), PREVIEW_ORIGIN);
        await actual.text();

        const preflight = await fetch(`${base}/api/ping`, {
            method: 'OPTIONS',
            headers: { Origin: PREVIEW_ORIGIN, 'Access-Control-Request-Method': 'POST' },
        });
        assert.equal(preflight.status, 204);
        assert.equal(preflight.headers.get('access-control-allow-origin'), PREVIEW_ORIGIN);
        await preflight.text();
    });
});
