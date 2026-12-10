# CORS1 — backend CORS cleanup (diagnose + fix, no DB/frontend changes)

## Step 1 findings (before)
- Mount: `app.use(cors(corsOptions))` at `ms_fragrance_backend/src/app.js:24`, before routes and the global error handler (`app.js:68`).
- Allowed list (`src/config/env.js`, before): production default `https://attar-frontend-tau.vercel.app` only, plus `CORS_ORIGINS` (comma-split) and `FRONTEND_URL`. `msfragrance.in`/`www` were allowed only if present in those env vars on Vercel.
- No `Origin` header: `callback(null, true)` (`src/config/cors.js:8`, before) — request proceeded.
- `credentials: true` (`cors.js:20`, before and after).
- Rejected origin: `callback(new Error('Origin is not allowed by CORS'))` (`cors.js:16`, before) reached `errorHandler`, logged `[UNHANDLED_ERROR]` with stack (`src/shared/errors/error-handler.js:18-24`, before) and answered `500 {error:'Internal server error'}`. No ACAO header was set.

## Changes
- `src/config/cors.js`: origin callback now returns a typed `AppError('Origin is not allowed by CORS', 403, 'CORS_ORIGIN_NOT_ALLOWED')` (`createCorsRejection`, line 5) carrying the normalized origin — never a plain Error into `[UNHANDLED_ERROR]`, never `*`, never reflecting arbitrary origins (only the normalized exact/pattern-matched origin is returned). Factories `createCorsOriginHandler`/`createCorsOptions` (lines 17/32) added for testability; `corsOptions` shape and `credentials: true` (line 37) unchanged for `app.js`.
- `src/shared/errors/error-handler.js:37`: `CORS_ORIGIN_NOT_ALLOWED` answered `403 {error:'Origin is not allowed by CORS'}` with no stack in body or log; one warn line `[CORS_REJECTED] {origin, method, path}` via `logCorsRejected` (line 7), in-memory rate limit once per origin per 10 minutes. Route is not reached; no ACAO header. Disallowed preflight therefore gets the same clean 403 (allowed preflight still ends 204 from the cors package).
- `src/config/env.js`: `normalizeOrigin` (line 15) lowercases, strips trailing slashes, drops default ports (https:443/http:80), keeps non-default ports; applied to request origins and list entries alike. Production defaults now explicitly include `https://msfragrance.in` and `https://www.msfragrance.in` (lines 94-95) alongside `attar-frontend-tau.vercel.app`.
- Patterns (opt-in, off by default): `CORS_ALLOWED_ORIGIN_PATTERNS` parsed at startup (line 103) by `compileCorsOriginPattern` (line 36) / `parseCorsOriginPatterns` (line 68). https only; exactly one `*` in the first DNS label; converted to an anchored regex (`*` -> `[a-z0-9-]+`, never endsWith/includes); requires a team suffix and >=3 DNS labels (bare `*.vercel.app`, `attar-*.vercel.app`, no-suffix, http, port/path/multiple-`*` rejected at startup with a named error). Example: `https://attar-frontend-*-officialbadshahyou2-5434s-projects.vercel.app`.
- `.env.example`: documents `CORS_ALLOWED_ORIGIN_PATTERNS=` (empty) with the 2-line preview-cookie risk note.
- No-Origin requests unchanged (`callback(null, true)`), confirmed by unit and HTTP tests.

## Tests
- New `tests/unit/config/cors.test.js` (15 tests, registered in `tests/run.js`): exact apex+www, normalization, no-Origin, disallowed (403/no-ACAO/no-stack/one rate-limited warn/no `[UNHANDLED_ERROR]`/route not reached, cookie+query never logged), allowed+disallowed preflight, preview-pattern match (actual+preflight), pattern rejections, env-startup rejection.
- `node --test tests/unit/config/cors.test.js` -> 15/15 pass.
- Full backend `npm test` -> 562 pass, 4 fail, 1 skip. The 4 failures are pre-existing in `tests/unit/customer/cart.reducer.test.js` (REFRESH_STOCK/UPDATE_QUANTITY, same 4 standalone; untouched by this change).

## Deploy notes
- Restart/redeploy the backend (Vercel) to pick up the change; optionally set `CORS_ALLOWED_ORIGIN_PATTERNS` only if previews must use the live API with cookies.
- Known limitation: the 10-minute rejection log window is per-process/in-memory (each serverless instance logs once per origin per window).
