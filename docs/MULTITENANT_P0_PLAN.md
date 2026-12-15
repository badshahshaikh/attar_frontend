# MT2 — P0 implementation plan: tenant plumbing, MS Fragrance = store 1

Read-only plan (no code built). Builds on `docs/MULTITENANT_FEASIBILITY.md`. **12 tasks max, app alive after each:**
additive nullable `store_id` → scoped code behind `TENANT_MODE` → `NOT NULL` → per-store uniques → RLS permissive.

**Migration numbering:** existing files are `001`, three clashing `002_*`, `003`, `006` (006 is max; applied manually, no runner).
P0 uses fresh monotonic **010–014** with descriptive suffixes, `IF NOT EXISTS`/guarded `DO` blocks like `schema.sql`; never renumber/reuse. Buffer 007–009 left free for in-flight work.

**Pre-P0 live-DB gate (before P0-01 code lands):** ① `pg_dump` full backup + Supabase branch/snapshot, *test the restore*; ② apply pending idempotent migrations in order: `001_relationship_constraints.sql`, `002_customer_management.sql`, `002_manual_order_fields.sql`, `003_ensure_product_generic_columns.sql` (the idempotent twin of `002_generic_products.sql` — apply 003 only, verify columns/indexes exist); ③ dedupe phones (SELECT in P0-02), then apply `006_customer_phone_unique.sql` (dry-run `BEGIN…ROLLBACK` first, pattern in its header); ④ record row counts per table. **No P0 task starts until 006 is green** — phone dedupe is a prerequisite for per-store uniques.

**Dedupe/precheck SELECTs (ids/counts only, run in P0-01 and again in P0-02):**
```sql
-- duplicate normalised phones (006 header STEP 1): groups must be 0 before 012 uniques
SELECT RIGHT(REGEXP_REPLACE(COALESCE(phone,''),'[^0-9]','','g'),10) phone, array_agg(id) ids, COUNT(*) n
FROM public.users WHERE role='customer' AND RIGHT(REGEXP_REPLACE(COALESCE(phone,''),'[^0-9]','','g'),10)<>''
GROUP BY 1 HAVING COUNT(*)>1;
-- values that must be unique per store later (expect 0 dup groups in single-store data)
SELECT LOWER(sku),COUNT(*) FROM products WHERE sku IS NOT NULL GROUP BY 1 HAVING COUNT(*)>1;
SELECT LOWER(email),COUNT(*) FROM users WHERE email IS NOT NULL GROUP BY 1 HAVING COUNT(*)>1;
SELECT order_number,COUNT(*) FROM orders GROUP BY 1 HAVING COUNT(*)>1;
SELECT return_number,COUNT(*) FROM returns GROUP BY 1 HAVING COUNT(*)>1;
SELECT route_path,COUNT(*) FROM seo_settings GROUP BY 1 HAVING COUNT(*)>1;
SELECT name,COUNT(*) FROM brands GROUP BY 1 HAVING COUNT(*)>1;   -- same query for categories
SELECT slug,COUNT(*) FROM products WHERE slug IS NOT NULL GROUP BY 1 HAVING COUNT(*)>1; -- dup slugs allowed today; report only
SELECT COUNT(*) FROM orders o LEFT JOIN users u ON u.id=o.user_id WHERE o.user_id IS NOT NULL AND u.id IS NULL; -- orphans, expect 0 (001 header list)
SELECT COUNT(*) FROM information_schema.columns WHERE table_name='products' AND column_name IN ('status','sku','sale_price','variants'); -- expect 4
```

---

## P0-01 — Live-DB preflight (ops gate, no code)
- **Goal:** live DB at known-good baseline (pending migrations applied, phones deduped, backup proven).
- **Files:** none created/changed (ops only; checklist = this doc). **Migration:** applies existing `001`, `002_customer_management`, `002_manual_order_fields`, `003`, `006` (above).
- **Must NOT change:** app code, data values (dedupe only via operator decisions per 006 header), `public/sitemap.xml`/`vercel.json`.
- **Tests:** run every SELECT above; record outputs. **Verify:** counts match pre-backup; `/api/health/db` green; backend `node tests/run.js` baseline (563 pass / 4 known cart failures).
- **Rollback:** restore `pg_dump`/Supabase snapshot. **Effort: S.**

## P0-02 — Migration 010: `stores` + nullable `store_id` + backfill (additive)
- **Goal:** tenant column exists everywhere, all rows = store 1, old code unaffected (flag does not exist yet).
- **Files:** create `ms_fragrance_backend/migrations/010_tenant_stores_and_nullable_store_id.sql` only. Creates `stores(id,slug UNIQUE,name,status,default_currency,order_prefix,return_prefix,invoice_prefix,created_at)`, `store_domains(id,store_id FK,host UNIQUE,type,verified_at,is_primary)`; seeds store 1 (`ms-fragrance`, prefixes `MSF`/`RMA`/`INV`) + domains `msfragrance.in`, `www.msfragrance.in`; `ADD COLUMN IF NOT EXISTS store_id BIGINT REFERENCES stores(id)` on all 15 tables of MT1 §1; `UPDATE … SET store_id=1 WHERE store_id IS NULL` each; non-unique `(store_id,…)` indexes on hot tables (orders, products, users, seo_settings).
- **Must NOT change:** any existing column/index/unique; `website_settings` keeps its name in P0.
- **Tests:** migration dry-run `BEGIN; \i 010…; SELECT count(*) FROM <t> WHERE store_id IS NULL; ROLLBACK;` expect 0 nulls in tx. **Verify:** table counts unchanged; app boots on old code.
- **Rollback:** `store_id` columns are inert — leave them, or `DROP COLUMN` (no code reads them). **Effort: S.**

## P0-03 — `TENANT_MODE` flag + `resolve-tenant` middleware + `withTenant` helper
- **Goal:** every request carries a store (store 1 fixed while flag off); tx-scoped `app.store_id` available; zero behavior change with flag off.
- **Files:** create `backend/src/shared/middleware/resolve-tenant.js`, `backend/src/shared/database/tenant-context.js` (AsyncLocalStorage `run({storeId})`/`currentStoreId()`), `backend/src/shared/database/tenant-query.js` (`withTenant(storeId,cb)` wrapping existing `withTransaction` at `postgres-database.js:185`: `SELECT set_config('app.store_id',$1,true)` first, then callback with client query); change `backend/src/config/env.js` (`tenant:{mode:process.env.TENANT_MODE||'off',fallbackStoreId:1}`), `backend/src/app.js` (mount resolver **before** `cors()`/`cookieParser()`, after `trust proxy`; webhook route exempt — see P0-09), `backend/src/composition/container.js:20` + module containers only if they need `withTenant` injection.
- **Resolver logic:** flag off → store 1. Flag on → match `Origin` hostname, else `Host`, else `X-Store-Host`, against `store_domains` (small in-process cache, TTL 60s); unknown host → 404 `STORE_NOT_FOUND`; result on `req.store` + ALS. API is cross-origin (storefront ≠ API host), so `Origin`/`X-Store-Host` is the primary key — Host alone would always be the backend domain.
- **Pooler behaviour:** `set_config(...,true)` is transaction-local: set inside `BEGIN…COMMIT`, auto-clears at tx end. On Supabase transaction pooler (:6543, already assumed at `postgres-database.js:42-43,88-90`) the pooler pins a server connection *per transaction*, so the GUC is safe; a session-level `SET` would leak to the next tenant reusing that pooled connection — forbidden. Overhead: +1 RTT per tx (expected ~0.3–1 ms local, ~1–5 ms remote pooler); reads stay explicit-`WHERE` (no tx, no overhead) — `withTenant` only arms RLS for existing transactional paths (returns, order create, bulk upsert, address upsert). Measure with the existing >1000 ms slow-query log in `postgres-database.js`.
- **Frontend:** create `frontend/src/context/StoreContext.jsx` (minimal: store slug/host from `window.location.hostname`, no styling), change `frontend/src/config/api.js:1` to send `X-Store-Host` header (public, non-auth).
- **Must NOT change:** any repository SQL yet; session/JWT behaviour; flag-off response shapes.
- **Tests:** unit `tests/unit/tenant/resolve-tenant.test.js` (off→store1; on→domain match by Origin/Host/header; unknown→404); `tenant-query.test.js` (set_config called with `true`, inside tx, cleared after). **Verify:** flag off = byte-identical smoke (products, settings, seo public, login); flag on locally = same.
- **Rollback:** `TENANT_MODE=off` (env only). **Effort: M.**

## P0-04 — Retrofit settings + SEO (10 SQL statements)
- **Goal:** first scoped slice, smallest surface.
- **Files:** `backend/src/modules/settings/settings.repository.js` (2 SQL: `getByKey`, `upsert` — add `store_id` predicate/stamp; keep `ON CONFLICT (setting_key)` until P0-11), `backend/src/modules/seo/seo.repository.js` (8 SQL, all `seo_settings` by route/product/list); containers unchanged (ALS carries store).
- **Must NOT change:** `website_settings` schema name, SEO public response fields (`PUBLIC_FIELDS`), sitemap URL building.
- **Tests:** leak tests — seed fake store 9 row with same `route_path`/`setting_key` in test DB (rolled-back tx), assert store 1 reads/writes never see it and vice versa. **Verify:** `GET /api/settings/footer`, `/api/seo/public/:route`, `/api/seo/public/sitemap` identical with flag on.
- **Rollback:** flag off (predicates filter store 1 = all data). **Effort: S.**

## P0-05 — Retrofit catalog: brands, categories, products (22 SQL statements)
- **Goal:** public catalogue is tenant-safe.
- **Files:** `backend/src/modules/catalog/catalog.repository.js` (10 SQL: brands 5 + categories 5), `backend/src/modules/products/product.repository.js` (12 SQL / 10 query calls, incl. bulk create/update used by `BulkUpsertProductsUseCase.js:74`), `backend/src/modules/products/product.query-builder.js` (list/search/count predicates), `backend/src/composition/container.js` only if DI needs `withTenant`.
- **Must NOT change:** product payload shape/validators (`parseProductPayload`), slug generation, search semantics.
- **Tests:** leak tests per method (list/get-by-id/slug/search/bulk upsert/delete: store 9 product with same SKU/slug invisible, update by store-1 id cannot touch store-9 row even if id guessed in test data). **Verify:** storefront shop/product pages + admin products identical flag-on.
- **Rollback:** flag off. **Effort: M.**

## P0-06 — Retrofit users + addresses (33 SQL statements), guest-claim scoping
- **Goal:** identities/addresses tenant-safe; guest orders can only be claimed within same store.
- **Files:** `backend/src/modules/auth/user.repository.js` (19 SQL: users 13, addresses 3, orders 3 — includes `ON CONFLICT (user_id,address_type)` at `:30`, keep target until P0-11), `backend/src/modules/customer/customer-address.repository.js` (14 SQL), `backend/src/modules/customer/customer-order.repository.js` `claimGuestOrders`/`findByEmail|Phone` callers (scope by store in addition to phone/email), `backend/src/modules/auth/auth.service.js` register/login lookups (store predicate).
- **Must NOT change:** password hashing, token contents (claim added in P0-09), address upsert semantics, 23505→409 mapping.
- **Tests:** leak tests — same email/phone in store 9 must not collide, login, or claim store-1 guest orders; address default/type uniqueness per store. **Verify:** register/login/profile/address CRUD smoke flag-on (test accounts only).
- **Rollback:** flag off; note pre-existing duplicate-phone rows stay untouched. **Effort: M.**

## P0-07 — Retrofit orders + returns (74 SQL statements)
- **Goal:** transactional core tenant-safe (the largest slice).
- **Files:** `backend/src/modules/customer/customer-order.repository.js` (31 SQL: orders 14, order_items 8, users 5, products 4 — stock decrement, `linkRazorpayOrder`, `findByRazorpayOrderId`/`markPaid` stay order-id anchored but must stamp/check store), `backend/src/modules/returns/returns.repository.js` (43 SQL: returns 11, return_items 7, orders 7, history 4, refunds 4+3, users 4, products 3), `backend/src/modules/returns/application/return-policy.js` unchanged except store-aware order fetch via repository.
- **Must NOT change:** pricing/stock rules, return eligibility/quota logic, Razorpay verify amounts, `withTransaction` boundaries (now inside `withTenant` from P0-03).
- **Tests:** leak tests — order/return fetched by id/order_number/return_number from store 9 returns not-found for store 1; cross-store return creation against store-9 order rejected; stock never decremented cross-store. **Verify:** manual order + return create/approve/refund flow flag-on (seeded test order).
- **Rollback:** flag off. **Effort: L.**

## P0-08 — Retrofit analytics last (33 SQL) + cache-key fix
- **Goal:** dashboards cannot leak or serve another store's cached numbers.
- **Files:** `backend/src/modules/analytics/analytics.repository.js` (33 SQL / 16 query calls: orders 12, products 6, users 5, order_items 4, refunds/returns 6), `backend/src/modules/analytics/analytics.controller.js:28-32` (`buildCacheKey` → `` `${storeId}:${endpoint}:${JSON.stringify(query)}:admin` ``, store from `req.store`), `analytics.cache.js` unchanged.
- **Must NOT change:** response shapes, date-range/series logic, TTL env.
- **Tests:** cache-key unit test (same query, two stores → two keys); leak tests — summary/revenue/customers/products/refunds totals exclude store 9 seeded rows. **Verify:** admin dashboard numbers identical flag-on for store 1.
- **Rollback:** flag off (all rows are store 1). **Effort: M.**

## P0-09 — Auth hardening: JWT store claim, service-key scope, cookies, dynamic CORS
- **Goal:** sessions and origins are tenant-bound; platform service key cannot act cross-store.
- **Files:** `backend/src/modules/auth/auth.service.js:24-39` (add `storeId` claim; accept legacy no-claim tokens only while flag off), `backend/src/shared/middleware/authenticate.js` (reject token whose `storeId` ≠ `req.store.id` when flag on; service-key fallback gets `storeId` pinned to `req.store` and is refused on store-scoped admin routes unless `SERVICE_KEY_STORE_ID` matches — simplest P0 rule: service key only valid for store 1 and only from server-to-server calls), `backend/src/modules/auth/auth.cookie.js` + `config/env.js:131-145` (cookie stays host-only to the API domain in P0 — same-site cross-origin as today; set `Domain` only when API moves under store domains, P1), `backend/src/config/cors.js` (origin callback reads `req.store` domains via resolver mounted in P0-03; env origins remain fallback when flag off), `backend/src/app.js` (resolver before `cors()`; webhook route: resolve tenant by order lookup after signature check — in P0 single-store, verify with env secret as today, assert order's `store_id` = resolved store).
- **Frontend:** no change (credentials already `include`).
- **Must NOT change:** cookie names (`jwt`/`customer_jwt`), expiries, login endpoint contracts.
- **Tests:** token for store 9 rejected on store 1 admin+customer routes; service key cannot read store 9; CORS preflight from unknown origin 403, from store domain allowed. Existing sessions: flag-on flip invalidates claim-less tokens → users re-login once (acceptable, note in go/no-go).
- **Rollback:** flag off (legacy tokens accepted again). **Effort: M.**

## P0-10 — Store-scoped uploads, prefixes and invoice brand
- **Goal:** no hard-coded `MSF`/`RMA`/`INV`/brand/logo remains on server paths touched by P0.
- **Files:** `backend/src/modules/products/application/use-cases/UploadProductImageUseCase.js:48-51` (path → `stores/{storeId}/products/product-{id}/image-{ts}.{ext}`; storage adapter unchanged), `backend/src/modules/customer/customer.service.js:17-25` (`buildOrderNumber(date, prefix)` from `stores.order_prefix`), `backend/src/modules/returns/application/use-cases/CreateReturnUseCase.js:14-25` (same for `return_prefix`), `backend/src/modules/orders/invoice/invoice.util.js:13-14,33,100` + `invoice.generator.js:45-48,93,122-130,363` (brand name/logo/wordmark params passed from `GenerateInvoiceUseCase` reading store row + footer settings `brand`), `frontend/src/features/admin/orders/utils/invoiceShare.js:14` (brand passed in, mirror updated), `frontend/src/services/paymentRazorpay.js` (`name:'MS Fragrance'` → store name from `StoreContext`). Existing uploaded objects are **not moved** in P0.
- **Must NOT change:** PDF layout/money math, order/return number format for store 1 (defaults reproduce `MSF-…`/`RMA-…` exactly), image validation/optimisation.
- **Tests:** invoice-util/generator tests with a fake store brand; prefix unit tests; upload path test asserts prefix. **Verify:** invoice PDF + WhatsApp share for a seeded order flag-on look identical for store 1.
- **Rollback:** flag off restores constants via defaults (seeded prefixes equal today's). **Effort: M.**

## P0-11 — Migrations 011 + 012: `NOT NULL`, FKs, per-store uniques
- **Goal:** schema enforces tenancy even if a future query forgets the predicate.
- **Files:** create `migrations/011_tenant_not_null_and_fks.sql` (`ALTER … SET NOT NULL` on all 15 `store_id`s after re-running the null-count SELECTs; FKs already added in 010), then `migrations/012_tenant_per_store_uniques.sql`: drop global uniques and recreate — `products (store_id,LOWER(sku)) WHERE sku IS NOT NULL`, `users (store_id,LOWER(email))`, `users (store_id,username)`, `users (store_id,phone_normalized) WHERE role='customer' AND phone_normalized IS NOT NULL` (replaces 006 global), `brands/categories (store_id,name)`, `website_settings (store_id,setting_key)`, `orders (store_id,order_number)`, `returns (store_id,return_number)`, `seo_settings (store_id,route_path)`, `addresses` one-default/type indexes gain `store_id`, new `products (store_id,slug) WHERE slug IS NOT NULL`; change `backend/src/modules/settings/settings.repository.js:26` `ON CONFLICT (store_id,setting_key)` and `user.repository.js:30` address conflict target in the same deploy.
- **Must NOT change:** data rows, index names used by code (none), slug values (dup slugs: report in P0-01; if any exist, 012 slug index creation will fail → resolve manually first, do not auto-rename URLs in P0).
- **Tests:** tx dry-run of both files with `ROLLBACK`; duplicate-insert probes per unique (same value different store OK in test DB, same store rejected). **Verify:** full backend + frontend suites; login/checkout smoke.
- **Rollback:** 011/012 are the first non-flag-reversible step — restore from P0-01 backup, or forward-fix (old uniques can be recreated additively; code's conflict targets reverted with the deploy). **Effort: M.**

## P0-12 — Migration 013 RLS (permissive) + leak-test harness + TENANT_MODE go-live
- **Goal:** DB backstop on, two-store leak harness green, production flip is a checklist not a leap.
- **⚠️ Finding (verified on this Supabase DB): the role the app connects with has `rolbypassrls = true`, so `ENABLE`/`FORCE ROW LEVEL SECURITY` are bypassed by it and migration 013 alone gives NO protection. FORCE only removes the table-owner exemption; it does not stop a `BYPASSRLS` (or superuser) role. Until P0-12a below is done and the app connects as the new role, RLS is NOT a backstop — tenant isolation rests only on the explicit `WHERE store_id` predicates (P0-04…08) and the leak harness.**
- **Files:** create `migrations/013_tenant_rls_permissive.sql`; create `backend/tests/integration/tenant/leak-harness.test.js` (+register in `tests/run.js`); optionally `backend/scripts/tenant-smoke.mjs` (flag-on probe script). RLS: `ENABLE` + `FORCE ROW LEVEL SECURITY` on all 15 tables (keep FORCE as belt-and-braces for a future non-owner app role; it is not the protection — P0-12a is); permissive policy `USING (current_setting('app.store_id',true) IS NULL OR current_setting('app.store_id',true)='' OR store_id = current_setting('app.store_id')::bigint)` with matching `WITH CHECK` — unset GUC (flag-off/legacy paths) passes during soak; tighten to required-GUC in P1. Policies must be written `TO msf_app` (named role from P0-12a), not left role-less.
- **Leak harness (the P0 acceptance test):** test-only fake store 9 seeded per repository in rolled-back transactions; for **every** repository assert store-1 context cannot list/get/update/delete store-9 rows and vice versa (settings, seo, brands, categories, products, users, addresses, orders, order_items, returns + items/history/refunds, analytics totals, sitemap URLs, invoice fetch, upload path prefix, cache keys). Any `FAIL` blocks go-live.
- **Must NOT change:** production data (store 9 exists only inside test transactions), flag default in code (`off` until checklist passes).
- **Verify:** harness green; `TENANT_MODE=on` staging smoke (storefront, admin, checkout, Razorpay test-mode webhook, invoice); pooler log shows no `[PG_POOL_ERROR]`.
- **Rollback:** flag off (policies permissive-pass without GUC) → `DISABLE ROW LEVEL SECURITY` if needed; 013 is additive. **Effort: M.**

### P0-12a — Dedicated application role (`msf_app`) so RLS actually binds (gates P0-12)
- **Goal:** app connects as a non-owner, non-superuser, `NOBYPASSRLS` login role with least-privilege grants, so the 013 policies (and future tightening) are enforced by the database, not just by app `WHERE`s. **Until this step is done and verified, RLS is NOT a backstop (see P0-12 finding).**
- **Files:** create `backend/migrations/014_tenant_app_role.sql` (role + grants; the password is supplied by the operator at run time via psql variable `-v app_pw=…` / `ALTER ROLE … PASSWORD :'app_pw'` — never committed); change `backend/src/config/env.js` docs comment + `.env.example` (new `DATABASE_URL` user format, no code change — `postgres-database.js` already takes the URL as-is), deploy env only. Migrations/admin (`psql`, `pg_dump`) keep using the `postgres` direct connection.
- **SQL (run as `postgres` via direct connection :5432 or SQL Editor, test DB first):**
  ```sql
  SELECT rolname, rolsuper, rolbypassrls, rolcanlogin FROM pg_roles WHERE rolname IN ('postgres','msf_app') ORDER BY rolname;
  -- expect BEFORE: postgres rolsuper=t(or f) rolbypassrls=t  ← the finding; msf_app absent
  CREATE ROLE msf_app LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD :'app_pw';
  GRANT USAGE ON SCHEMA public TO msf_app;
  GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO msf_app;      -- 15 tenant tables + stores/store_domains
  GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO msf_app;                     -- identity columns
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO msf_app;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO msf_app;
  -- deliberately NOT granted: CREATE on schema public, TRUNCATE/REFERENCES/TRIGGER/MAINTAIN, ownership of anything
  SELECT rolname, rolsuper, rolbypassrls, rolcanlogin FROM pg_roles WHERE rolname = 'msf_app';
  -- expect AFTER: msf_app rolsuper=f rolbypassrls=f rolcanlogin=t
  ```
- **Connection string (verified in Supabase docs, "Connect to your database" → Endpoints):** shared-pooler username differs by mode — direct/dedicated use `postgres`, shared pooler uses `postgres.[PROJECT-REF]`, and **a custom role through the shared pooler uses `[ROLE].[PROJECT-REF]`**. So the app's transaction-pooler URL becomes `postgresql://msf_app.[PROJECT-REF]:[PASSWORD]@[POOLER-HOST]:6543/postgres` (same host/port/db as today, only the user-prefix changes; percent-encode the password if it has special chars). **Uncertain — verify on the test DB, do not assume:** (1) whether the project database password authenticates `msf_app` through Supavisor or the role needs its own password as created above (docs' roles page shows `CREATE ROLE … WITH LOGIN PASSWORD …`; test `psql` via the pooler string and `SELECT current_user, session_user;`); (2) whether custom roles are accepted on the shared pooler on this plan — docs give no plan restriction for the `[ROLE].[PROJECT-REF]` form, but the *dedicated* pooler is documented as `postgres`-only, so P0-12a uses the shared pooler :6543 the app already uses; (3) Supavisor propagation delay after role creation (docs troubleshooting `worker_not_found` — retry for a few minutes before declaring failure); (4) bare-role username on a *direct* connection (docs only specify the pooler form — direct stays `postgres`-only for admin/migrations in P0).
- **Tests:** create `backend/tests/integration/tenant/rls-role.test.js` (register in `tests/run.js`, gated on `MT3_TEST_DATABASE_URL_APP` pointing at the *test* DB pooler string): connect **as `msf_app` itself** (real LOGIN connection — not `SET ROLE` from `postgres`, which would not prove bypass behaviour), assert `current_user='msf_app'` and the `pg_roles` row `rolbypassrls=false`; inside a rolled-back tx with `set_config('app.store_id','1',true)`, seed a store-9 row as `postgres` first, then as `msf_app` assert: cross-store `SELECT` returns 0 rows, cross-store `UPDATE`/`DELETE … RETURNING` match 0 rows and the store-9 row is intact afterwards, `INSERT` with `store_id=9` fails `42501` (WITH CHECK), same-store read/write works. Any failure blocks go-live.
- **Must NOT change:** `postgres` role or its password, Supabase managed roles (`anon`/`authenticated`/`service_role` — app does not use PostgREST), app code paths, pool sizing (still :6543 transaction mode, prepared statements off as today).
- **Verify:** `SELECT current_user` through the new pooler string = `msf_app`; app smoke (login, products, checkout test-mode, invoice) green on staging with the new `DATABASE_URL`; `[PG_POOL_ERROR]` absent.
- **Rollback:** switch `DATABASE_URL` back to the `postgres.[PROJECT-REF]` pooler string and redeploy (env-only; the role/grants can stay harmlessly). Note the tradeoff explicitly: rolling back the connection string also rolls back RLS enforcement — explicit app `WHERE store_id` predicates (P0-04…08) still apply, which is exactly the pre-12a state. **Effort: M.**

---

## Go / no-go checklist for `TENANT_MODE=on` in production
- [ ] P0-01 backup restored successfully in staging; pending migrations (001/002s/003/006) applied and SELECTs recorded.
- [ ] 010 dry-run in tx: 0 null `store_id`; row counts unchanged.
- [ ] `node tests/run.js` + frontend vitest at/above baseline (known failures only: cart ×4, Products bulk-delete ×2, Header slug ×1).
- [ ] Leak harness (P0-12) green on staging DB; slug-duplicate report reviewed (P0-11 gate).
- [ ] P0-12a: `pg_roles` shows `msf_app rolbypassrls=f, rolsuper=f`; app connects as `msf_app` via pooler (`SELECT current_user`); `rls-role.test.js` green on test DB (cross-store read/write blocked for the real login role).
- [ ] Rollback rehearsed: flag off → smoke pass; 011/012 restore path timed.
- [ ] Comms: admin/customer sessions re-login once on flip (P0-09); deploy in low-traffic window; watch `[DB_SLOW_QUERY]`/`[PG_POOL_ERROR]` for 1 h.

## Risks (top 5) & mitigations
1. **Missed predicate in 176 SQL statements** → explicit `WHERE store_id` + per-repository leak tests (P0-04…08) + harness (P0-12) before flip; RLS (013) is a backstop **only after P0-12a** — until then the app role's `rolbypassrls=true` makes ENABLE/FORCE RLS inert (verified finding, P0-12).
2. **Session-GUC leak on Supabase transaction pooler** → only `set_config(...,true)` inside `withTransaction` (P0-03); grep-ban bare `SET app.store_id`; harness asserts sequential two-store requests on warmed pool.
3. **011/012 fail on duplicate data** (phones, SKUs, slugs) → P0-01 SELECTs + 006 applied first; tx dry-runs; slug index gated on report.
4. **Auth/session breakage at flip** (claim-less tokens, service key) → legacy accepted while flag off (P0-09), windows + re-login comms, flag-off rollback.
5. **Perf surprise from tx-wrapping reads** → explicit-`WHERE` reads (no tx), `set_config` only where tx exists; slow-query log watched at flip.

## Total effort & postponable to P1
**Total: 3×S + 9×M + 1×L + ops ≈ 15–22 dev-days** (includes P0-12a M; P0-07 is the only L).
Postpone to P1+: creating store 2 / provisioning UI + super-admin module; custom-domain verification flow; per-store Razorpay credentials & Route splits; `website_settings`→`store_settings` rename; global accounts/`store_members`; moving existing storage objects under `stores/1/…`; required-GUC RLS tightening; plans/quotas; AI site-spec/product services; frontend theme engine + runtime prerender/sitemap replacement.
