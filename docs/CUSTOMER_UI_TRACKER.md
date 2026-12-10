# CUSTOMER UI TRACKER — Task CM6

Source of truth for the customer UI rework. Read-only step 1 findings; updated after each step 2 item. No backend, API contract, validator, or migration changes.

## Flows traced

| # | Flow | Entry point | Files involved (JSX/JS) | CSS/SCSS | Shared components used | Service file | Notes |
|---|------|-------------|-------------------------|----------|------------------------|--------------|-------|
| (a) | Open Customers list | `/admin/customers` (App.jsx:90) | App.jsx (110), Customers.jsx (334) | Customers.css (53), components/admin/admin.css (1327) | PageHeader (14), DataTable (431) | adminUserService.js (82): fetchCustomers | List has inline add/edit CustomerForm (364) and inline details modal |
| (b) | Click Add customer | Customers.jsx "Add Customer" button | Customers.jsx, components/admin/CustomerForm.jsx (364) | Customers.css, admin.css | CustomerForm (own overlay/dialog/header/footer, not shared) | createCustomer | No focus trap, no Esc, no body-lock, 409 shown as generic alert |
| (c) | Click Edit | Customers.jsx row → CustomerForm(initialValues) | Customers.jsx, CustomerForm.jsx | as above | as above | updateCustomer | Same modal, prefilled |
| (d) | Open customer details | Customers.jsx name link → inline modal | Customers.jsx (lines 270-331) | Customers.css (.customer-details-modal, .customer-detail-grid) | none (hand-rolled modal) | fetchCustomer, fetchCustomerOrders | Not a page; no /admin/customers/:id route; no avatar, no stat cards |
| (e) | Create manual order | Orders.jsx → ManualOrderModal | Orders.jsx (671), components/ManualOrderModal.jsx (479) | Orders.css, admin-shared.css (153) | own overlay (`order-modal-overlay`) | adminOrderService.js (120): createManualOrder, fetchCustomers, fetchCustomerOrderAddresses, productService | Payload must stay identical |

### CSS/Sass inventory

| File | Lines | Imported? | Status |
|---|---|---|---|
| src/index.css | 214 | main.jsx | Design tokens — reuse |
| src/components/admin/admin.css | 1327 | AdminLayout.jsx | Token-based; `.admin-modal` max-width 440px conflicts with `.customer-form-modal` 760px (Customers.css) |
| src/pages/Admin/Customers.css | 53 | Customers.jsx | Will be replaced |
| src/styles/admin/shared/admin-shared.css | 153 | Admin.jsx, BulkProducts.jsx, SeoSettings.jsx, ProductForm.jsx, Categories.jsx, FooterSettings.jsx | Token-based; reused by 5 pages — do not touch |
| src/styles/admin/pages/admin.css | 31 | Admin.jsx (dead page, not routed) | Do not touch |
| src/pages/Admin/Admin.css | 31 | Admin.jsx only | Dead page — do not touch |
| src/styles/admin.scss | 6 | **nowhere** | Dead old SCSS — do not import; candidate for removal |
| src/styles/admin/_layout.scss | 274 | admin.scss only | Dead old SCSS (hardcoded 220px sidebar, `rgba(0,0,0,0.4)`) |
| src/styles/admin/_buttons.scss | 55 | admin.scss only | Dead old SCSS (hex `#e4c9c4`, `#b42318`) |
| src/styles/admin/_forms.scss | 68 | admin.scss only | Dead old SCSS (hardcoded `rgba(142,122,99,.25)` focus) |
| src/styles/admin/_table.scss | 197 | admin.scss only | Dead old SCSS (`min-width: 900px` on tables → horizontal scroll at 390px if reactivated) |
| src/styles/admin/_pagination.scss | 14 | admin.scss only | Dead old SCSS |
| src/styles/admin/_dashboard.scss | 188 | admin.scss only | Dead old SCSS (hexes, undefined `var(--color-primary)`) |

`admin.scss` and its partials are **not imported anywhere in src/** — verified by grep. They are dead old SCSS.

### CSS conflicts / duplication / hard-coded values (not tokens)

1. `.admin-modal` (admin.css:1222) max-width 440px vs `.customer-form-modal` (Customers.css:14) max-width 760px — two different modal widths for the same add/edit flow.
2. Two overlay implementations: `.admin-modal-overlay` (admin.css:1207, z-index 100) and `.admin-modal-overlay` (admin-shared.css:139, z-index 400) — duplicate class name, different z-index.
3. `_table.scss:10` — `min-width: 900px` on `.admin-table` forces horizontal scroll on 390px screens.
4. Hard-coded colours outside tokens: `_buttons.scss` `#e4c9c4`, `#b42318`; `_forms.scss` `rgba(142,122,99,.25)`; `_dashboard.scss` `#fff8f6`, `#e4c9c4`, `#2e7d32`, `#e65100`, undefined `var(--color-primary)`; `admin-shared.css:139` fallback `rgba(26,24,23,0.35)`.
5. Inline JS style in CustomerForm.jsx:283 (`marginRight: '8px'`).

## File plan

### Will change
- `src/App.jsx` — add `/admin/customers/:id` route (CustomerDetails page)
- `src/pages/Admin/Customers.jsx` — rework list: toolbar (search, status filter, sort), new columns (avatar+initials, stacked email/phone, orders, total spent, StatusBadge, joined, actions), mobile cards, empty state, no-results + Clear filters, skeleton rows, error + Retry; use shared Modal for add/edit; drop inline details modal
- `src/pages/Admin/Customers.css` — replace; remove `.customer-form-modal` / `.customer-details-modal` if unused after rework
- `src/components/admin/CustomerForm.jsx` — form content only inside Modal; 2-col desktop / 1-col mobile; Basic (name, phone, email, alternate phone, active switch), Billing address, Shipping address + "Same as billing", Notes; inline errors; 409 EMAIL_TAKEN/PHONE_TAKEN under the correct field
- `src/components/admin/Modal.jsx` — NEW shared pop-up: backdrop, sticky header (title + close), scrollable body, sticky footer (Cancel + primary with loading), desktop drawer 560px, mobile full-screen sheet, body-scroll lock, focus trap, Esc closes, restore focus, aria-modal + labelled title, unsaved-changes confirm
- `src/components/admin/StatusBadge.jsx` — NEW shared badge (active/inactive + neutral)
- `src/components/admin/admin.css` — add Modal/StatusBadge styles (tokens only); remove/reconcile conflicting `.admin-modal` if superseded
- `src/pages/Admin/CustomerDetails.jsx` — NEW page: avatar, name, StatusBadge, Edit button, 3 stat cards (orders, total spent, last order), contacts, addresses, order history table with pagination, empty/loading/error/not-found states
- `src/pages/Admin/components/ManualOrderModal.jsx` — use shared Modal; customer picker, items, totals, validation, loading/error; API payload unchanged
- `docs/CUSTOMER_UI_TRACKER.md` — this file (updated per item)
- `docs/ISSUE4_UI_SUMMARY.md` — NEW plain-language summary (updated per item)

### Reuse as is
- `src/components/admin/DataTable/DataTable.jsx` — search, sort, pagination, skeletons, empty, error states already exist
- `src/components/admin/DataTable/DataTable.test.jsx` — no change
- `src/components/admin/PageHeader.jsx` — reuse
- `src/components/admin/AdminLayout.jsx` — reuse
- `src/services/adminUserService.js` — no change (backend rule: omitted address keys keep stored address, null clears; service untouched)
- `src/index.css` — tokens only, reuse
- `src/styles/admin/shared/admin-shared.css` — imported by 5 pages, reuse

### Do not touch
- `ms_fragrance_backend/` — backend, API contracts, validators, migrations excluded
- `src/pages/Admin/Admin.jsx`, `src/pages/Admin/Admin.css`, `src/styles/admin/pages/admin.css` — dead admin index page, not routed
- `src/styles/admin.scss` + partials — dead old SCSS (not imported); delete only if nothing imports (grep shows nothing imports)
- All other pages/components (Products, Orders page shell, Returns, etc.)
- `public/sitemap.xml`, `vercel.json` — touched by build only, restored afterwards

## UI problems (id | screen | problem | how found | severity | status)

| ID | Screen | Problem | How found | Severity | Status |
|---|---|---|---|---|---|
| CUST-01 | Customer details | Details open in an inline modal; no page at `/admin/customers/:id`; no avatar, no stat cards (orders/total spent/last order) | Code reading (Customers.jsx:270-331) | High | Open |
| CUST-02 | Customers list | No shared StatusBadge; inline `.status` spans inconsistent with SeoSettings inline badge | Code reading | Medium | Open |
| CUST-03 | Add/Edit | Modal width conflict (440px vs 760px); no focus trap, no Esc close, no body-scroll lock, no restore focus | Code reading (CustomerForm.jsx, admin.css) | High | Open |
| CUST-04 | Add/Edit | No "Same as billing" toggle; billing/shipping are independent fieldsets | Code reading (CustomerForm.jsx:305-335) | Medium | Open |
| CUST-05 | Add/Edit | 409 EMAIL_TAKEN / PHONE_TAKEN shown as a generic alert, not under the correct field | Code reading (Customers.jsx:131-140, CustomerForm.jsx:209) | High | Open |
| CUST-06 | Customers list | No skeleton rows (list level), no "no results / Clear filters" state, no card view on mobile | Code reading | Medium | Open |
| CUST-07 | Manual order | Standalone overlay (`order-modal-overlay`), not the shared pattern; 479-line monolith | Code reading (ManualOrderModal.jsx) | Medium | Open |
| CUST-08 | Styles | Dead SCSS partials not imported; hard-coded hexes/sizes (_table.scss min-width 900px) | Code reading | Low | Open |
| CUST-09 | List columns | Columns lack customer initials/avatar, stacked contact lines, orders, total spent, joined, actions | Code reading (Customers.jsx:160-185) | Medium | Open |

## Plan checklist

### Step 2.1 — DONE: shared Modal component
- New: `src/components/admin/Modal.jsx` — backdrop (z-index 600), sticky header (title + close), scrollable body, sticky footer (Cancel + primary with `Saving…` loading state), desktop drawer `min(100%, 560px)`, mobile full-screen sheet (@media max-width 640px), body-scroll lock (`html`/`body` overflow hidden), focus trap (Tab cycle + focusin pull-back), Esc closes, restores focus on close, `role="dialog" aria-modal` with `aria-labelledby`, unsaved-changes confirm when `dirty` (inline confirm pane, "Discard changes" / "Keep editing").
- CSS added to `src/components/admin/admin.css` (tokens only; no hex): `.admin-popup-backdrop`, `.admin-popup`, `.admin-popup-header/body/footer`, `.admin-popup-close`, `.admin-popup-confirm`.
- Next: wire CustomerForm into Modal.

### Step 2.2 — DONE: Add/Edit customer form inside Modal
- `CustomerForm.jsx` is now form-only content (React.forwardRef, exposes `requestSubmit`); overlay/dialog/header/footer removed (owned by Modal). Sections: Basic (name, phone, email, alternate phone, active switch; password/send-invite-later kept for create), Billing address, Shipping address with "Same as billing" (shipping mirrors billing, fields disabled), Notes. 2-col desktop / 1-col mobile via existing `.admin-form-grid`. Inline errors incl. server 409 mapped to email/phone field from message text ('A customer with this email/phone already exists'). Backend address rule unchanged (full address objects sent; service untouched).
- `admin.css`: added `.admin-field--hidden`.
- Tests updated: `CustomerForm.test.jsx` (harness renders form inside Modal; same coverage + same-as-billing + 409 field errors), `Modal.test.jsx` (new).
- Next: StatusBadge + Customer details page.

### Step 2.3 — DONE: Customer details page + StatusBadge
- New: `src/components/admin/StatusBadge.jsx` (active/inactive/default, token colours, 12px text) + CSS in admin.css.
- New: `src/pages/Admin/CustomerDetails.jsx` — avatar, name, StatusBadge, Edit button, 3 stat cards (orders, total spent, last order), contact + addresses, order history DataTable with pagination, not-found / loading / error(with Retry) / empty-orders states.
- `App.jsx`: new route `/admin/customers/:id` → CustomerDetails (lazy).
- Next: list page rework.

### Step 2.4 — DONE: Customers list page rework
- `Customers.jsx`: toolbar (search via DataTable, status filter, sort via DataTable, "Clear filters" when filters active), columns (avatar+initials, name, stacked email/phone, orders, total spent, StatusBadge, joined, View/Edit actions), mobile card view (isMobile < 640px) with skeleton rows while loading, empty state ("No customers match your filters" / "No customers found"), error banner with Retry. Add/Edit via Modal + CustomerForm; name/View navigates to `/admin/customers/:id`.
- `Customers.css` rewritten (tokens only); old `.customer-form-modal` / `.customer-details-modal` / `.customer-detail-grid` removed (superseded by Modal + CustomerDetails page).
- Next: ManualOrderModal onto Modal.

### Step 2.5 — DONE: Manual order pop-up on shared Modal
- `ManualOrderModal.jsx`: wrapped in shared Modal (title 'Create manual order', Cancel + 'Create order' footer with loading state, focus trap, Esc, body lock). Removed its own `order-modal-overlay` and duplicate header close. All sections, validation, totals and the `createManualOrder` payload are unchanged. Order-details modal in `Orders.jsx` + `Orders.css` order-modal styles untouched (still used there).
- Next: clean-up + tests.

### Step 2.6 — PENDING: CSS clean-up
- Grep-verify nothing imports replaced CSS before deletion. Dead SCSS (`src/styles/admin.scss` + partials — not imported anywhere) listed as unused, not deleted pending decision.

## Remaining verification checklist

- [ ] Tests: Modal focus + Esc; Same as billing; 409 field errors; StatusBadge; empty states; updated Customers/CustomerForm/ManualOrderModal tests pass
- [ ] `npm run lint` clean (errors), `npm run build` passes, `npm test` passes
- [ ] No horizontal scroll at 390px/1440px (CSS audit: no fixed/min-width tables; `_table.scss` dead), font sizes ≥ 12px
- [ ] `public/sitemap.xml` and `vercel.json` restored to HEAD after build
- [ ] docs/ISSUE4_UI_SUMMARY.md written; CM6 STATUS set in .agent-bridge.md

## Backend / DB note

The local DB is missing pending migrations (`.agent-bridge.md` CM1: `002_customer_management.sql` not applied, `users.status` missing). `/api/users` may return 500 against a live DB lacking migrations. All verification uses mocked service responses (vitest), matching the existing test approach; this is stated in each check. No backend files are changed.
