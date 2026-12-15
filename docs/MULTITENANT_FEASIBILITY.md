# MT1 — Multi-tenant feasibility (single shared Postgres, `store_id`, subdomain/custom domain)

Read-only study. `store_id|tenant` occurs **0 times** in `src/`, backend `src/`, `schema.sql`, `migrations/` today.

## 1. Inventory — tables (`schema.sql`), `store_id`? uniques to re-scope

| Table | Lines | Needs `store_id` | Uniques/constraints that must become per-store |
|---|---|---|---|
| `products` | `schema.sql:1` | Yes | `products_sku_lower_uniq (LOWER(sku))` `:48` → `(store_id,LOWER(sku))`; **new** `(store_id,slug)` — slug today has *no* unique (`:26`, grep 0 hits) |
| `users` | `:74` | Yes (customers + store staff; see §4) | `username UNIQUE :76`, `LOWER(email) :91`, `phone_normalized` (`migrations/006…sql:70-72`, customers only) → all `(store_id,…)` |
| `website_settings` | `:95` | Yes → `store_settings` | `setting_key UNIQUE :97` → `(store_id,setting_key)` |
| `brands` / `categories` | `:141,:162` | Yes (per-store copies; seeds `:149,:170`) | `name UNIQUE :143,:164` → `(store_id,name)` |
| `addresses` | `:180` | Yes (denorm. from user for RLS) | `addresses_one_default/one_admin_type :199-200` add `store_id` |
| `orders` | `:204` | Yes | `order_number UNIQUE :206` → `(store_id,order_number)`; prefix hard-coded `MSF-` (`customer.service.js:17-25`) |
| `order_items` | `:235` | Yes (denorm.; via order otherwise) | none new; FK `product_id SET NULL` must also match store |
| `customer_cart_items` / `customer_wishlist` | `:256,:267` | Yes *if* ever used | `UNIQUE(user_id,product_id,size) :264` / PK `:271` add store. **Backend SQL refs = 0**; live cart is `localStorage` (`context/CartContext.jsx:9,17`, `WishlistContext.jsx:8`) |
| `returns` / `return_items` / `return_status_history` / `return_refunds` | `:280,:307,:333,:350` | Yes (history/refunds denorm.) | `return_number UNIQUE :282` → per-store; `return_items UNIQUE(return_id,order_item_id) :321`, `return_refunds.return_id UNIQUE :352` already parent-scoped |
| `seo_settings` | `:368` | Yes | `route_path UNIQUE :371` → `(store_id,route_path)` |

**Global tables: none today.** Proposed globals: `stores`, `plans` (new, §8); `store_domains` is per-store rows but `host` globally unique. Migration numbering already clashes (three `002_*.sql`); new migrations `010+`, applied manually/`pg_dump` style as in `006…sql:31-40` (no runner found).

## 2. SQL inventory — 176 statements, **0 tenant-scoped**

Counted `FROM|JOIN|INTO|UPDATE <table>` in backend `src/` (154 js files; `query()` injected via containers, e.g. `composition/container.js:20`):

| Table | SQL | Table | SQL |
|---|---|---|---|
| products | 28 | addresses | 17 |
| users | 28 | returns | 12 |
| orders | 36 | return_items 7 · history 4 · refunds 9 | 20 |
| website_settings | 2 | seo_settings | 8 |
| brands 5 · categories 5 | 10 | cart/wishlist | 0 |

Every repository (catalog, products, auth/user, customer orders/addresses, returns, analytics, seo, settings) filters only by `id`/slug/route — adding `store_id = $n` is needed in **all 176** (plus `INSERT`s must stamp it, FK targets must match store). Analytics: 16 `query(sql,…)` calls in `analytics.repository.js:122-623` aggregate *all* orders/users — highest leak risk.

## 3. Global state to tenant-ise

| Area | Evidence | Multi-tenant change |
|---|---|---|
| DB pool | singleton `new Pool` `infrastructure/database/postgres-database.js:78-90`; `DB_POOL_MAX` default 2 on Vercel / 10 local (`config/env.js:115`); Supabase txn pooler :6543 unnamed statements `:42-43,88-90` | Keep **one** pool; tenant via `SET LOCAL app.store_id` inside tx (session `SET` unsafe on txn pooler) |
| Config/env | frozen `config` `env.js`; Razorpay keys `:153-156`, storage bucket `:151`, JWT secret, AI keys (`.env.example:16-18,29,38,44-45`) | Platform secrets stay env; **per-store**: Razorpay creds, webhook secret, brand/GST, AI budget. Email/SMTP: **none exists** (0 `nodemailer/sendMail` hits) — invites/resets need new sender |
| CORS | hard-coded prod origins `env.js:93-95` (`msfragrance.in`…) + optional patterns | Resolve origins from `store_domains` per request |
| Cookies/JWT | `jwt` 7d / `customer_jwt` 30d, `auth.cookie.js`, `env.js` auth block; **no `Domain` attr**; one `JWT_SECRET` | Host-only cookie works per subdomain; custom domain needs `Domain=<host>`. Add `store_id` (+ `kind: platform|store`) to JWT claims |
| Rate limits | `express-rate-limit` IP-keyed, per-instance memory (`auth.routes.js:6,16,23`, `customer.routes.js:8,15`) | Key = `store_id+ip+route`; shared store (Redis) — serverless instances don't share counters today |
| Caches | analytics key `` `${endpoint}:${query}:admin` `` (`analytics.controller.js:28-32`), per-process Map 60s (`analytics.cache.js:8-14`) | Prefix `store_id:` or tenants leak each other's dashboards |
| Uploads | bucket `product-images` (`env.js:151`); path `products/product-{id}/image-{ts}` (`UploadProductImageUseCase.js:48-51`); local `/uploads` static (`app.js:34`) | Prefix `stores/{store_id}/…`; bucket policies per prefix |
| Hard-coded brand | invoice `BRAND_NAME='MS Fragrances'` (`invoice.util.js:14`), logo paths (`invoice.generator.js:45-48`), order prefix `MSF-`, footer defaults (`FooterSettingsValidator.js:12-20`), SEO defaults (`GetSeoSettingsUseCase.js:4-6`), frontend `Header.jsx:265,561`, `Footer.jsx:27,46,52`, `SeoHead.jsx:6` | All from store settings; **no GSTIN/tax-breakdown anywhere** (grep `GST` = 0) — invoicing compliance is greenfield |

## 4. Auth

One `users` row = one global identity: `role ∈ {admin,customer}` (`schema.sql:79`); admin login rejects non-admins (`auth.service.js:33-39`, JWT `{id,username,role}`), customer JWT `{id,email,role:'customer'}` (`:24-27`); every admin route `authenticate + requireRole('admin')` (e.g. `orders.routes.js:19-41`). Risks: (a) same email/phone in two stores impossible (global uniques §1); (b) `BACKEND_SERVICE_KEY` fallback mints `role:'admin'` (`authenticate.js` service-key branch) — must never cross tenants; (c) guest-order claiming by phone/email (`auth.service.js:63-66,88`) would claim across stores unless store-scoped. **Design:** `users.store_id` + `role ∈ {customer,store_admin,staff}` for v1 (same person in 2 stores = 2 rows); `platform_admins(user_id)` + separate platform-domain cookie/`requirePlatformAdmin` for you; `store_members(account_id,store_id,role)` only if global staff logins are wanted later (M, defer).

## 5. Frontend

Routes are store-agnostic paths (`App.jsx:60-96`); API base is build-time `VITE_API_URL` (`config/api.js:1`); theme is static CSS vars (`index.css:4-38`); footer/seo already fetch global settings (`FooterContext`, `services/footerSettingsService.js`) so the *shape* exists — scope it by tenant. Build-time scripts don't scale: `scripts/generate-sitemap.mjs:7,32` bakes one `SITE_URL` sitemap + rewrites every product redirect into `vercel.json`; `scripts/prerender.mjs:82,112` prerenders ≤100 products/route at build. Per store that is O(stores×products) build time/files. **Replace with:** host→tenant resolution (Vercel middleware/rewrite by `Host`), runtime `GET /api/seo/public/sitemap?host=…` (already dynamic server-side, `GetSitemapUseCase.getSitemap` uses one `siteUrl` from `seo.container.js:82`), on-demand head injection per host; custom domains via Vercel domain attach + DNS TXT verification against `store_domains`.

## 6. Payments & invoices

Minimal hand-rolled Razorpay client (`razorpay.client.js` fetch, Basic auth), keys from env only (`customer.container.js:40-41`); server creates order, returns `keyId` to browser (`customer.service.js:513`), verifies HMAC (`:524-545`) and webhook `payment.captured` (`payment-webhook.router.js`, raw-body before `express.json()` in `app.js:27`). Good news: browser never needs a per-store key baked in. **Per-store options:** (v1) BYO keys stored encrypted in `store_payment_credentials` (envelope encryption, KMS) — webhook secret resolved by looking up `razorpay_order_id → store` first, then verifying HMAC (order lookup is the trust anchor, amount re-checked server-side as today); (v2/marketplace) Razorpay Route linked sub-accounts per store (`X-Razorpay-Account`, splits/transfers) — needs store KYC/onboarding, platform charges, refund liability split. Invoices: PDFKit generator is presentational only; brand/logo/tax must come from store settings (§3).

## 7. AI

Reusable pieces: strict-JSON-schema text gen (`shared/ai/product-ai.service.js:buildProductDataRequest`, `additionalProperties:false`, “never invent price/stock”), pluggable text/image providers (`text-provider.js`, `image-provider.js`), routes `POST /ai-fill`, `/ai-image` (`product.routes.js:23,29`), transactional `BulkUpsertProductsUseCase`. Blockers: master-bottle reference image is MS-Fragrance-specific (`master-product-image.js:11`, `product-ai.service.js:258-275`); keys/quota global. **Plug-in points:** new `modules/ai-site-spec` (prompt → validated `SiteSpec` JSON → apply via existing validators/use-cases in one tx) and extend ai-fill → “add product by prompt”: prompt → schema → operator confirm → `parseProductPayload` (`product.validator.js:150+`: requires `name,brand,price`, optional `sku,slug,sizePricing{size:price},variants,options,tags,attributes,dimensions,seo,imageUrls`) → `CreateProductUseCase`. Meter every call into `usage_counters` (§8).

## 8. Design (propose, don't build)

**Tables:** `stores(id,slug UNIQUE,name,status,plan_id FK,timezone,currency)` · `store_domains(store_id,host UNIQUE,type,verified_at,is_primary)` · `plans(id,code UNIQUE,limits JSONB)` · `store_members` (deferred, §4) · `store_settings(store_id,setting_key,setting_value,UNIQUE pair)` (absorbs `website_settings`) · `store_payment_credentials(store_id UNIQUE,razorpay_key_id,secret_enc,webhook_secret_enc,mode)` · `usage_counters(store_id,metric,period_start,count,UNIQUE triple)` · `ai_jobs/ai_usage` (append-only cost log). Tenant column: `store_id BIGINT NOT NULL REFERENCES stores(id)` everywhere (§1), leading index `(store_id,…)` per query pattern. **RLS:** `ENABLE ROW LEVEL SECURITY` + policies `store_id = current_setting('app.store_id')::bigint` on all tenant tables, app connects as non-owner role, `SET LOCAL` per tx; keep app-level `WHERE` too (defence in depth), RLS as backstop.

**New/changed files (effort):**

| Path | Purpose | Effort |
|---|---|---|
| `backend/src/shared/middleware/resolve-tenant.js` + `store_domains` repo | Host/subdomain/`X-Store-Slug` → `req.store`, 404 unknown host | M |
| `backend/src/shared/database/tenant-query.js` | `withTenant(storeId, fn)` tx + filter helper; retrofit 176 SQL statements + INSERT stamping | L |
| `backend/src/modules/platform/{stores,domains,plans,members,provisioning}` | Super-admin CRUD; provisioning = tx creating store + domains + settings/footer/seo seeds + first admin | L |
| `backend/src/shared/middleware/require-platform-admin.js`, JWT `store_id` claim | Platform vs store auth split | S |
| `backend/src/modules/payments/store-razorpay.provider.js` | Per-store credential resolution + webhook-by-order lookup; Route sub-accounts later | M |
| `backend/src/modules/ai-site-spec/*`, `…/ai-products/*` | Site-spec schema/apply; prompt→product (reuse adapters + `parseProductPayload`) | L / M |
| `backend/src/modules/quotas/*` | `usage_counters` increments, plan checks on AI/orders/uploads | M |
| `frontend/src/context/StoreContext.jsx`, `features/theme/applyTheme.js` | Fetch store by host, set CSS vars/title/footer/seo | M |
| `frontend/middleware.ts` (Vercel) / rewrite rules | Host → tenant rewrite, dynamic sitemap/head; retire build prerender | M |
| `frontend/src/pages/Admin/Platform/*` | Your super-admin UI (stores, domains, plans, usage) | L |

**MS Fragrance → store 1 migration:** ① `pg_dump` backup + Supabase branch, dry-run in tx with `ROLLBACK` (pattern `006…sql:31-37`); ② create `stores` row `ms-fragrance`, add **nullable** `store_id`, backfill all rows, dedupe first (phone dup group known, `006` unapplied); ③ add per-store uniques (§1) *alongside* old ones, `NOT NULL`, indexes; ④ deploy tenant-scoped code behind `TENANT_MODE` flag (old code ignores column = rollback path), resolve host `msfragrance.in` → store 1; ⑤ drop old uniques, enable RLS permissive→enforcing. Rollback = flag off + keep columns (additive only until ⑤).

**Roadmap:** **P0** tenant plumbing, MSF-only (store_id, resolver, scoped SQL, leak tests) · **P1** provisioning + `{slug}.platform` subdomains, own footer/seo/theme/storage prefix, manual/UPI payments — *smallest demoable to first external user* · **P2** custom domains + per-store Razorpay (BYO keys) + plans/quotas · **P3** AI site-spec + AI product-by-prompt · **P4** Route marketplace splits, RLS enforce, Redis rate-limit/cache, audit/exports.

**Risks (ranked):** 1) tenant leak via missed `WHERE` (176 sites, analytics cache, webhook order lookup, sitemap) — RLS + leak tests per repo. 2) Auth bleed (service key, cookie `Domain`, JWT without store claim). 3) Payments/compliance (key custody, Route KYC, no GSTIN/invoice tax). 4) Connection exhaustion (below). 5) AI cost/abuse + hallucinated catalogue (quota, confirm-before-apply, never-invent-price rule already exists). 6) Per-tenant backup/restore & deletion.

| Model | Isolation | Ops | Vercel/Supabase impact |
|---|---|---|---|
| **Shared DB + `store_id` (recommended)** | App+RLS enforced | 1 schema to migrate | 1 pool/instance (`DB_POOL_MAX=2`); Supabase limits shared by all tenants (Free ≈500 MB DB; Pro ≈8 GB included — check current plan), pooled conns are per-project |
| Schema per store | Stronger, still app-enforced | Migration × N, search_path juggling | Same pool possible, but txn-pooler + `SET search_path` friction; provisioning slower |
| DB per store | Strongest | N projects/pools — breaks Free tier (project caps), backups × N | Connection math explodes on serverless; only for enterprise tenants later |

**Readiness:** data 3/10 · auth 4/10 · config 3/10 · frontend 2/10 · payments 5/10 · AI 6/10.
