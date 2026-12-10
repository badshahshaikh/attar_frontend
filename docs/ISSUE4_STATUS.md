# Issue #4 — Customer Management: verification status

- **Repo:** `badshahshaikh/attar_frontend`
- **Issue:** #4 — `[Feature] Implement Customer Management and Manual Customer Creation` — **OPEN**
- **Verified:** 2026-12-10
- **Branch:** `main`, HEAD `401a5c3` — **matches `origin/main`**
- **Working tree:** clean except `ms_fragrance_backend/.env.example` (modified, unrelated) and untracked `docs/*`, `.agent-bridge.md`
- **Method:** GitHub REST API (read-only; `gh` CLI is not installed and no `GITHUB_TOKEN`/`GH_TOKEN` is set), git history, source inspection, read-only `information_schema`/`pg_indexes` SELECTs. No data-changing SQL, no code changes.
- Issue text and comments were treated as untrusted requirements only.

## Existing comments and related PRs

**Existing comment (mine):** `badshahshaikh`, 2026-12-09 20:05 UTC. First visible line: **"What works (28 of 36 checks)"**. It claims 28/36 checks pass, manual orders fail because the 7 order columns are missing and `002_manual_order_fields.sql` was never applied, phone duplicates are code-only with 1 duplicate group, and lists UI issues. It recommends no hard delete.

**Related PRs**

| PR | Title | Author | State | Merged | Files | Key files |
|----|-------|--------|-------|--------|-------|-----------|
| #11 | Implement admin customer management | kuldeep1125 | closed | 2026-12-07 13:07 | 26 (+1471/−286) | `users/*`, `user.repository.js`, `migrations/002_customer_management.sql`, `CustomerForm.jsx`, `Customers.jsx`, `adminUserService.js` |
| #12 | Add admin manual order creation | kuldeep1125 | closed | 2026-12-07 13:50 | 31 (+1426/−44) | `migrations/002_manual_order_fields.sql`, `customer.service.js`, `customer-order.repository.js`, `ManualOrderModal.jsx`, `Orders.jsx` |
| #13 | Extend shared admin DataTable | kuldeep1125 | closed | 2026-12-07 13:52 | 4 (+456/−98) | `DataTable.jsx`, `Customers.jsx` |
| #10 | Generic products + variants | kuldeep1125 | closed | 2026-12-07 13:11 | 46 | `customer-order.repository.js`, `customer.service.js` (variant pricing/stock) |

Related commits after PRs: `e4edf6c` (rate limits on customer routes), `dc674f2` (DataTable controls).

**Recent `main` commits (HEAD `401a5c3`)**

```
401a5c3 enhance AI Fill diagnostics with structured logging and request tracking
b973f2b add missing generic product columns and improve error logging
be39dab Merge pull request #16 from badshahshaikh/admin-ui-redesign
2c332e3 Merge pull request #14 from badshahshaikh/copilot/upgrade-admin-dashboard-analytics
21bfb25 refactor(seo): update import paths, enhance button accessibility, and improve layout styles
```

**Corrections to `docs/CUSTOMER_MANAGEMENT_AUDIT.md` (re-verified on current code/DB)**

- Address edits **UPDATE in place** (`user.repository.js:27-36`); they are not deleted and recreated on every save. Rows are deleted only when an address is removed (`:46-56`). This was already true in PR #11.
- New phones are **stored normalised** to 10 digits (`users.validator.js:24-40`); all 5 current customer phone values match `^[6-9][0-9]{9}$`.
- The table already has an **overflow wrapper** and the shared table renders empty/loading states (`DataTable.jsx:303-350`, `admin.css:510-514`).
- The audit test customer (id 17) is still present.
- The audit's "28 of 36" mixed functional, DB and design checks; this report separates functional requirements from database/design readiness.

---

## (a) Summary

**Functional requirements (A–F): 32 of 34 done (94%), 2 partly (6%), 0 not done.**

| Area | Result | Percent |
|------|--------|---------|
| Backend / API function | 28 done, 2 partly (E.4 manual-order reuse, E.5 phone uniqueness) out of 30 | **93%** |
| Database readiness | 3 of 5 checks pass | **60%** |
| Frontend function | 8 of 8 flows work (list, search, filter, sort, add/edit, details, order history, loading/error) | **100%** |
| Frontend design quality | 1 pass, 2 partial, 5 fail out of 8 design checks | **25%** |

The gap between "function" and "design": the module works, but the form/details/badges do not yet follow the shared admin patterns.

---

## (b) Requirement table

### A. Create customer manually

| ID | Requirement | Status | Evidence |
|----|-------------|--------|----------|
| A.1 | Auto customer ID | DONE | `schema.sql:74-75` identity PK; `user.repository.js:83-99` insert without id |
| A.2 | Full name | DONE | `schema.sql:80`; `users.validator.js:52-58`; `user.repository.js:88,93` |
| A.3 | Phone | DONE | `schema.sql:81`; `users.validator.js:24-40` (10-digit, +91 stripped); stored normalised |
| A.4 | Optional email | DONE | `schema.sql:77` nullable; `users.validator.js:19-22`; `user.repository.js:90-91` |
| A.5 | Alternate phone | DONE | `schema.sql:82`; `users.validator.js:100`; `user.repository.js:87`; `CustomerForm.jsx:270-274` |
| A.6 | Billing + shipping address | DONE | `schema.sql:180-200`; `user.repository.js:8-56,101-106`; `CustomerForm.jsx:305-339` (line2/country included) |
| A.7 | City / state / country / PIN | DONE | `schema.sql:189-192`; `users.validator.js:70-87` requires line1/city/state/PIN, country defaults India |
| A.8 | Customer notes | DONE | `schema.sql:83`; `users.validator.js:63`; `user.repository.js:87`; `CustomerForm.jsx:341` |
| A.9 | Active / inactive status | DONE | `schema.sql:84`; `users.validator.js:96-99`; list filter `user.repository.js:244-247` |
| A.10 | Created / updated dates | DONE | `schema.sql:86-87`; update sets `updated_at = NOW()` `user.repository.js:116`; `user.mapper.js:18-19` |

### B. Customer listing

| ID | Requirement | Status | Evidence |
|----|-------------|--------|----------|
| B.1 | Pagination | DONE | `user.repository.js:226-275`; `GetCustomersUseCase.js:20-30`; `DataTable.jsx:192-227` |
| B.2 | Search name / phone / email | DONE | `user.repository.js:230-243` (ILIKE + digits-normalised phone); `users.validator.js:129` |
| B.3 | Filters | DONE | Status filter `users.validator.js:130`, `user.repository.js:244-247`, `Customers.jsx:244-255` |
| B.4 | Sort by name / created date | DONE | `user.repository.js:250-251,265`; `Customers.jsx:160-185,220-226` |
| B.5 | Details view | DONE | `user.repository.js:137-165`; `user.mapper.js:40-49`; `Customers.jsx:270-331` |

### C. Edit customer

| ID | Requirement | Status | Evidence |
|----|-------------|--------|----------|
| C.1 | Edit customer | DONE | `user.repository.js:111-135`; `UpdateCustomerUseCase.js:4-34`; `Customers.jsx:118-123`; form `CustomerForm.jsx:46-170` |
| C.2 | Validation before save | DONE | Backend `users.validator.js:122-140` → 400 (`users.controller.js:69-77`); frontend field errors `CustomerForm.jsx:40-130` |

### D. Customer details

| ID | Requirement | Status | Evidence |
|----|-------------|--------|----------|
| D.1 | Info / contacts / addresses | DONE | `user.mapper.js:40-49`; `Customers.jsx:281-293` |
| D.2 | Total orders / value | DONE | `user.repository.js:139-140` COUNT/SUM; `user.mapper.js:46-47`; `Customers.jsx:289` |
| D.3 | Order history | DONE | `user.repository.js:167-180`; `Customers.jsx:302-326` with pagination |
| D.4 | Created date | DONE | `user.mapper.js:18`; `Customers.jsx:287` |

### E. Customer ↔ order relationship

| ID | Requirement | Status | Evidence |
|----|-------------|--------|----------|
| E.1 | Customer with 0 orders | DONE | LEFT JOIN `user.repository.js:139-145` |
| E.2 | One customer, many orders | DONE | `schema.sql:207` FK; count/list `user.repository.js:167-180` |
| E.3 | Manual + storefront customers | DONE | Both use `users` with `role='customer'` (`user.repository.js:88`; `auth.service.js:43-60`) |
| E.4 | Reuse customer for new orders | **PARTLY** | Selector/search wired (`ManualOrderModal.jsx:105-113`), but `POST /api/orders` cannot succeed — see Database |
| E.5 | Duplicate strategy | **PARTLY** | Email: unique index + case-insensitive lookup (`schema.sql:91`, `user.repository.js:64-67`). Phone: read-then-write only (`CreateCustomerUseCase.js:29-40`, `UpdateCustomerUseCase.js:9-20`), no DB index |

### F. APIs and compatibility

| ID | Requirement | Status | Evidence |
|----|-------------|--------|----------|
| F.1 | Create API | DONE | `POST /api/users` `users.routes.js:21`; 201 `users.controller.js:55-60` |
| F.2 | List API | DONE | `GET /api/users` `users.routes.js:18` |
| F.3 | Get API | DONE | `GET /api/users/:id` `users.routes.js:24` |
| F.4 | Update API | DONE | `PUT /api/users/:id` `users.routes.js:25` |
| F.5 | Search API | DONE | `search` param `users.validator.js:129` → `user.repository.js:230-243` |
| F.6 | Order history API | DONE | `GET /api/users/:id/orders` `users.routes.js:23`; `GetCustomerOrdersUseCase.js` |
| F.7 | Admin-only | DONE | `authenticate + requireRole('admin')` on every route `users.routes.js:18-25`; rate limit `:10-16`; 24 backend tests pass |
| F.8 | Storefront / guest compatibility | DONE | Guest `user_id = null` (`customer.service.js:404-412`); analytics excludes guests (`analytics.repository.js:422,465`) |

### UI measurements and design checks

Static CSS analysis (no browser/Playwright available in this environment, so these are computed box widths, not screenshots):

- **1440px:** admin main side padding 43.2px (`clamp(20px,3vw,48px)`, `admin.css:323-329`). Form modal max 760px (`Customers.css:13-15`) → 716px content; two-column fields are (716−18)/2 = **349px**; each address fieldset inner width ≈ **686px**, its two columns ≈ **334px**. Details modal max 860px → two 398px grid cells. Table fits comfortably.
- **390px:** admin main side padding 16px (`admin.css:862-863`) → table container **358px**. Modal overlay padding 24px each side (`admin.css:1207-1216`) → modal **342px**, content **298px**, address fieldset inner **268px**. Form and details grids collapse to one column (`admin.css:751-759`, `Customers.css:49-53`). Five table columns need roughly 650–900px with realistic names/emails → **horizontal scroll inside `.admin-table-wrap`** (`admin.css:510-514`), not page overflow.
- **Form height at 390px:** 10 main fields + 12 address rows ≈ 22 rows × ~60px ≈ **1300px+** inside `max-height: calc(100vh - 48px)`; it scrolls, but the two address blocks make it a long form.
- **Font sizes:** table 12.48px (`.78rem`), header 12px (`.75rem`), field label 12.8px (`.8rem`), legend 14.4px (`.9rem`), modal text 14.08px (`.88rem`), state 15.2px; `.btn-small` is **11.52px** (`.72rem`, `admin.css:651-654`) — below 12px.

| Design check | Result | Evidence |
|--------------|--------|----------|
| Compact/collapsible mobile form | FAIL | two open fieldsets `CustomerForm.jsx:305-339`; ~1300px tall at 390px |
| Shared status badge | FAIL | plain span `Customers.jsx:176-184`; Orders also plain (`Orders.jsx:51-59`), Returns uses `ReturnStatusBadge.jsx` |
| Helpful empty state (CTA/illustration) | PARTLY | title/message via `Customers.jsx:210-211`, no CTA/illustration |
| Shared details modal pattern | FAIL | bespoke `.customer-detail-grid` `Customers.css:34-39`; Orders uses `order-modal-section` |
| Table overflow wrapper | PASS | `DataTable.jsx:350`, `admin.css:510-514` |
| Text ≥12px | PARTLY | `.btn-small` 11.52px; rest ≥12px |
| Spacing tokens | FAIL | `gap: 4px 20px` `Customers.css:37` |
| Details loading skeleton | FAIL | text only `Customers.jsx:279` |

Score: 1 pass + 2 partial + 5 fail = **25%**.

### Database readiness (code vs actual local DB)

| Check | Status | Evidence |
|-------|--------|----------|
| Customer columns (`alternate_phone`, `customer_notes`, `status`, `updated_at`) | PASS | present in `information_schema` |
| `addresses.address_type` + one-per-type unique index | PASS | `addresses_one_admin_type` exists |
| Email unique index | PASS | `users_email_lower_uniq` exists |
| Phone unique index | **MISSING** | no `users.phone` unique index; 1 duplicate group (3 rows) in current data |
| `orders` columns needed for manual orders | **MISSING** | DB lacks `billing_address, discount, tax, customer_note, payment_method, payment_reference, shipping_method`; `migrations/002_manual_order_fields.sql` exists but is unapplied; **0 manual orders** in DB |

**Code done but database not migrated:** manual order creation (`customer.service.js:415-458`, `customer-order.repository.js:482-497` inserts all 7 columns). Until `002_manual_order_fields.sql` is applied, every manual order fails with PostgreSQL `42703 column does not exist`.

### Acceptance criteria checkboxes

- [x] Admin can manually create a customer.
- [x] Admin can view all customers.
- [x] Admin can search customers.
- [x] Admin can edit customer information.
- [x] Admin can view individual customer details.
- [x] Customer addresses can be managed.
- [x] A customer can exist without having any orders.
- [x] One customer can have multiple orders.
- [x] Existing online ordering functionality remains compatible.
- [ ] Duplicate customer handling is considered — **partly**: strategy exists, DB enforcement for phone does not.
- [x] Only authorized users can manage customer records.

---

## (c) Open work, ranked

| # | Work | Effort | Blocked by / notes |
|---|------|--------|--------------------|
| 1 | Apply `migrations/002_manual_order_fields.sql` (local + production) and retest manual order E.4 | **S** | DB write access + backup; unblocks manual orders and E.4 end to end |
| 2 | Clean the 1 duplicate phone group, then add a unique index on normalised phone (e.g. `regexp_replace(phone,'[^0-9]','','g')`) and handle 409 | **L** | Data cleanup/merge decision; 3 rows share a phone; after this E.5 is DONE |
| 3 | CustomerForm mobile: replace two always-open address fieldsets with accordion/tabs or a full-page form | **M** | Design decision; current modal is usable but very tall (≈22 field rows) |
| 4 | Details view: move to a dedicated page or reuse `order-modal-section` pattern; add skeleton | **M** | Shared layout decision |
| 5 | Empty state action + status badge consistency | **S** | DataTable already renders title/message; needs CTA/illustration and a shared badge |
| 6 | Minimum font size and spacing tokens in customer CSS | **S** | `.btn-small` is 11.52px; details grid uses `4px 20px` instead of tokens |
| 7 | Delete endpoint | **S** | Decision: skip; deactivate instead |
| 8 | Audit log, bulk operations, manual-order customer value aggregation | **L** | Deferred; not in issue scope |

**Manual order end to end: NO.** The UI, validator, customer selection and service code are present, but the insert fails because 7 `orders` columns are absent. No manual order exists in the DB.

---

## (d) Can the issue be closed?

**Not yet.** 10 of 11 acceptance boxes are genuinely met. The remaining checkbox is duplicate handling, which is PARTLY because phone uniqueness is not enforced by the database. Recommend closing #4 after item 2 above (or explicitly re-scoping the checkbox), and tracking the manual-order DB migration under issue #5. UI items can be a separate polish task.

If the team wants to close now: tick the duplicate checkbox only if code-level checks are accepted, and open a follow-up for the phone index + UI. That is a policy call, not a technical blocker for the customer CRUD scope.

---

## (e) Draft GitHub comment (updated version of my 9 Dec comment)

```markdown
Status update (re-verified 2026-12-10, main @ 401a5c3)
**Done**
- Admin customer CRUD from #11 (kuldeep1125, merged 07 Dec): create/list/get/update, addresses, notes/status, pagination/search/filter/sort, details + order history.
- `/api/users` is admin-only and rate-limited (#11, e4edf6c); storefront/guest orders stay compatible; analytics excludes guests.
- Shared DataTable (#13, kuldeep1125) gives empty/loading states and horizontal scroll.
- Tests pass: 24 backend + 21 frontend customer tests.

**Pending**
- Manual order POST still fails end to end: `002_manual_order_fields.sql` (#12, kuldeep1125) is unapplied here; `orders` lacks billing_address, discount, tax, customer_note, payment_method, payment_reference, shipping_method. 0 manual orders exist.
- Phone duplicates are code-only (read-then-write). No DB unique index; 1 duplicate group (3 rows) needs cleanup first. Email is indexed.
- UI: the 760px CustomerForm stacks two full address blocks; details use a bespoke grid, text-only loading and raw lowercase status. Orders also uses a plain status span; Returns has a badge.
- Audit log, bulk actions and delete endpoint are not built.

**Changed since my 9 Dec comment**
- Phones are normalised to 10 digits and all 5 current customer phones are clean; address edits UPDATE in place (no delete/recreate); DataTable now has empty/loading states and an overflow wrapper; customer routes are rate-limited.
- The audit test customer (id 17) is still present.

**Decisions**
- No hard delete: deactivate instead (orders/returns depend on the customer).
- Audit log and bulk actions deferred.

**Next**
1. Apply `002_manual_order_fields.sql` after a backup, then retest manual orders (E.4).
2. Clean the duplicate phone group, add a unique normalised-phone index, then tick the duplicate checkbox; remove test customer 17.
3. UI pass: address accordion/tabs, shared details layout/skeleton, shared StatusBadge, 12px minimum.
```

**Posting status:** not posted. `gh` is not installed and no GitHub token is available in this environment; approval is required before posting.
