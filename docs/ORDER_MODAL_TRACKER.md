# ORDER MODAL TRACKER — Task OR1

Source of truth for the "Create order" pop-up redesign on `/admin/orders`. Step 1 is read-only. UI only: no API payload, calculation, validator, backend or migration changes.

## Flow traced

Entry: `PageHeader` action button "Create order" (`src/pages/Admin/Orders.jsx:392-395`) sets `showCreateOrder`, which renders `ManualOrderModal` (`Orders.jsx:662-667`).

| Layer | File | Lines | Role in the flow |
|---|---|---|---|
| Page | `src/pages/Admin/Orders.jsx` | 671 | List page, "Create order" button, success notice, refreshes list + opens created order (`handleManualOrderCreated`, 147-152) |
| Modal | `src/pages/Admin/components/ManualOrderModal.jsx` | 478 | Customer search/create, addresses, product search, items, totals, submit |
| Shared shell | `src/components/admin/Modal.jsx` | 152 | Backdrop/dialog/header/body/footer, focus trap, Esc, body lock, dirty confirm |
| Shared badge | `src/components/admin/StatusBadge.jsx` | 12 | Active/inactive/default badge |
| Shared table | `src/components/admin/DataTable/DataTable.jsx` | 431 | Orders list (reused, not part of pop-up) |
| Page header | `src/components/admin/PageHeader.jsx` | 14 | Title + "Create order" action |
| Layout | `src/components/admin/AdminLayout.jsx` | 215 | Fixed sidebar (`z-index: 250`), renders `<Outlet />` inside `.admin-main` |
| Service | `src/services/adminOrderService.js` | 120 | `createManualOrder`, `fetchCustomerOrderAddresses` |
| Service | `src/services/adminUserService.js` | 82 | `fetchCustomers`, `createCustomer` |
| Service | `src/services/productService.js` | 343 | `fetchProducts`, `fetchProductFacets` |
| CSS (imported) | `src/styles/admin/pages/orders.css` | 496 | Imported by `Orders.jsx:13`; order details + old manual-order styles |
| CSS (shared) | `src/components/admin/admin.css` | 1477 | Loaded by `AdminLayout.jsx:19`; tokens, table, shared `.admin-popup` shell |
| CSS (tokens) | `src/index.css` | 214 | `--admin-*`, `--color-*`, radii, spacing, overlay tokens |
| Test | `src/pages/Admin/__tests__/ManualOrderModal.test.jsx` | 84 | Existing payload test |
| Test | `src/pages/Admin/__tests__/Orders.test.jsx` | 227 | Page/list/detail modal + "opens manual order workflow" |
| Test | `src/components/admin/__tests__/Modal.test.jsx` | 134 | Shared shell focus/Esc/lock/dirty tests |
| Dead CSS | `src/pages/Admin/Orders.css` | 329 | **Not imported anywhere** (only mentioned in comments); duplicate of the imported orders styles |
| Dead CSS | `src/styles/admin.scss` + `src/styles/admin/_*.scss` | 6 + 796 | Not imported anywhere; old hard-coded admin styles |

## File plan

### Will change
- `src/pages/Admin/components/ManualOrderModal.jsx` — rebuild body into 4 numbered section cards + sticky summary; segmented Existing/New customer; in-stock product picker; stock-limited quantity steppers; inline validation + error summary; dirty tracking; keep `createManualOrder` payload byte-for-byte.
- `src/components/admin/Modal.jsx` — add an opt-in `size="wide"` (1080px) variant, custom/footer-less mode and body class, without changing default 560px behaviour used by CM6.
- `src/components/admin/admin.css` — add `.admin-popup--wide` and order-popup shell rules (tokens only); keep default drawer rules.
- `src/styles/admin/pages/orders.css` — replace old `.manual-order-*` block with the new pop-up layout/stepper/summary/mobile-bar rules; keep order-detail modal rules.
- `src/pages/Admin/Orders.jsx` — only if needed for the success notice `role="status"`; list logic unchanged.
- `src/pages/Admin/__tests__/ManualOrderModal.test.jsx` — add focus/Esc, segmented control, duplicate 409, stock limit, summary values.
- `docs/ORDER_MODAL_TRACKER.md` — this file.

### Reuse as is
- `src/components/admin/StatusBadge.jsx` — customer status chips in search results/chips.
- `src/components/admin/PageHeader.jsx`, `DataTable`, `AdminLayout`.
- `src/services/*` — no contract changes; `fetchProducts` already supports `inStockOnly`.
- `src/index.css` tokens.
- `src/components/admin/__tests__/Modal.test.jsx` and `Orders.test.jsx` (keep green).

### Do not touch
- `ms_fragrance_backend/` — API, validators, migrations.
- `src/pages/Admin/Orders.css` — unused duplicate; leave in place and report as leftover (do not delete).
- `src/styles/admin.scss` + partials — dead SCSS; leave in place and report as leftover.
- Order-details modal markup/logic in `Orders.jsx` and its `.order-modal-*` CSS (only the shared overlay may receive a z-index guard).
- CM6 customer screens, other admin pages.

## UI problems found

| ID | Screen | Problem | How found | Severity |
|---|---|---|---|---|
| ORD-01 | Pop-up container | **Clipped left edge confirmed.** `.order-modal-overlay` sits at `z-index: 100` (`src/styles/admin/pages/orders.css:67`, duplicate `src/pages/Admin/Orders.css:62`) while `.admin-sidebar` is fixed at `z-index: 250` (`src/components/admin/admin.css:94`). The overlay is centred in the **viewport**, but the sidebar occupies the left **248px**; at ≤1348px the modal's left edge falls under the sidebar, which paints over it. Root cause = z-index below the sidebar + viewport-centred width, not a transform. Current shared `.admin-popup` already uses `z-index: 600` (`admin.css:1337`); the redesign must keep the pop-up above the sidebar. | Code reading, `orders.css:63-73`, `admin.css:89-105` | High |
| ORD-02 | Pop-up container | Whole dialog scrolls (`overflow-y: auto` on `.order-modal`) so the header/footer scroll away; no max-width 1080; no 90vh body-only scroll; no focus trap/Esc/body lock in the old overlay. | `orders.css:75-83`; shared Modal audit | High |
| ORD-03 | Layout | Single column, ~860px max; no 2-column form + sticky 320px summary; mobile has no sticky total/action bar. | `orders.css:339-341`, `ManualOrderModal.jsx:274-476` | High |
| ORD-04 | Customer | No segmented Existing/New control; "Create new customer" is a toggle button and creates immediately with no inline field errors; 409 duplicate shown as one generic `.admin-alert`; no "Use existing customer" recovery. | `ManualOrderModal.jsx:218-230, 286-333` | High |
| ORD-05 | Customer | Search results show name/email/phone only, no status badge; selected customer is a plain text line, no avatar/chip/Change action. | `ManualOrderModal.jsx:296-309` | Medium |
| ORD-06 | Items | Products are fetched without `inStockOnly`, so out-of-stock rows appear; no stock badge/low-stock warning; quantity is a free number input (max 99) checked only after "Add product"; no per-line stepper or stock cap. | `ManualOrderModal.jsx:140-148, 197-218, 407-412` | High |
| ORD-07 | Items | No empty state ("No items yet"); items table lacks line total; mobile keeps a wide table. | `ManualOrderModal.jsx:415-436` | Medium |
| ORD-08 | Payment | Totals render at the bottom of the form, not in a sticky summary; no item count/breakdown/payment-status badge; primary action only in the shared footer. | `ManualOrderModal.jsx:467-471` | High |
| ORD-09 | Validation | Only two submit checks (customer, items); address/number errors rely on native `required`; single `error` string, no error summary with field links, no inline email/phone/new-customer errors. | `ManualOrderModal.jsx:232-272` | High |
| ORD-10 | A11y / tokens | Text below 12px: `.65rem` (10.4px) at `orders.css:93`, `.72rem` (11.5px) at `orders.css:152,258`; inputs are ~34px tall, below 44px; focus rings are hard-coded `rgba(142,122,99,.25)` in the unused duplicate. | Code reading / CSS measurement | Medium |
| ORD-11 | Dirty close | Closing a partly filled form loses data with no confirm (shared Modal supports `dirty` but it is not passed). | `ManualOrderModal.jsx:274-282` | Medium |
| ORD-12 | CSS hygiene | Two copies of the order styles (`src/pages/Admin/Orders.css` unused; `src/styles/admin/pages/orders.css` imported); old dead SCSS partials still in repo. | Grep of imports | Low |

## Clipping-cause summary (for the report)

1. Fixed sidebar: `.admin-shell .admin-sidebar { position: fixed; z-index: 250 }` — `src/components/admin/admin.css:89-105`.
2. Old pop-up overlay: `.order-modal-overlay { position: fixed; inset: 0; z-index: 100 }` — `src/styles/admin/pages/orders.css:63-73` (and unused `src/pages/Admin/Orders.css:58-68`).
3. Because 100 < 250 the sidebar paints over the overlay; because the overlay is centred on the full viewport, the 860px modal's left edge (viewport centre − 430px) is under the 248px sidebar at every width below 1348px.
4. Fix: render the Create-order pop-up through the shared `.admin-popup-backdrop` (`z-index: 600`) and keep the wide dialog inside the padded viewport; never position it inside the content column.

## Plan checklist

- [x] 1. Container: 1080px wide, viewport-fixed above sidebar, 90vh, sticky header/footer, body-only scroll, focus trap/Esc/restore/aria, full-screen mobile.
- [x] 2. Layout: 2 columns (form + 320px sticky summary); numbered section cards.
- [x] 3. Customer card: accent-tinted, icon, Existing/New segmented control, debounced results with status badge, selected chip + Change, inline new-customer form with 409 per field + "Use existing customer".
- [x] 4. Addresses: 2-col shipping grid, saved-address selector, "Billing same as shipping" reveal.
- [x] 5. Items: in-stock products only, stock badges/low-stock warning, desktop table + mobile cards, quantity stepper capped at stock, line totals, remove, "No items yet".
- [x] 6. Payment/notes: discount/tax/shipping currency inputs, method, payment status, reference, shipping method, customer note (keep order status/internal notes for payload parity).
- [x] 7. Summary: count/subtotal/discount/tax/shipping/total/payment badge/Create order; mobile sticky bar with Details expander.
- [x] 8. Validation: inline errors, top summary with links, disabled submit while saving, success notice + list refresh, dirty-close confirm.
- [x] 9. Tokens only, ≥12px text, 44px inputs, visible focus, keyboard/screen-reader friendly, no new dependencies.
- [x] Tests + `npm run build`; restore `public/sitemap.xml` / `vercel.json`; measure 1440/1024/390.

## Implementation notes

- Shared `Modal` gained an opt-in `size="wide"` (1080px), `className`, `bodyClassName` and `footer` prop. Default 560px drawer, focus trap, Esc, body lock, restore focus and `aria-modal`/labelled title are unchanged.
- Create order uses `footer={null}`: the sticky action lives in the right summary (desktop) and in the sticky bottom bar (mobile), while the header stays fixed and only the left form scrolls.
- The payload passed to `createManualOrder` is unchanged: `customerId`, `shippingAddress`, `billingAddress`, `items[{productId,size,quantity}]`, `discount`, `shipping`, `tax`, `status`, `paymentStatus`, `paymentMethod`, `paymentReference`, `shippingMethod`, `notes`, `customerNote`.
- Totals reuse the existing expression `subtotal − discount + tax + shipping`; the summary only presents those values.
- Measured in headless Chrome against the built CSS (fixed backdrop `inset: 0`, padding 24px, width `min(100%, 1080px)`, centred): 1440×900 → dialog 1080×810 at left 180, right 1260; 1024×900 → 976×810 at left 24, right 1000; 390×844 → full-screen 390×844 at left 0. `scrollWidth === clientWidth` at all three (no horizontal page scroll). With the left form scrolled 600px, the summary stayed at top 115 (desktop) and pinned to the bottom on mobile. All edges ≥ 0 and above the 248px sidebar (`z-index` 600 vs 250).

## Verification notes

- Local DB still lacks `002_manual_order_fields.sql` (orders columns missing) and customer migrations are pending, so live `POST /api/orders` / `/api/users` may 500. All checks use mocked service responses; this is stated explicitly.
- Build regenerates `public/sitemap.xml` and `vercel.json`; both are restored to HEAD afterwards.
- Leftover unused files (not deleted): `src/pages/Admin/Orders.css` (duplicate, unreferenced) and the dead `src/styles/admin.scss` partials.
- Tests (`npx vitest run`): `ManualOrderModal.test.jsx` 5/5, `Orders.test.jsx` + `Modal.test.jsx` → 24/24 across the three OR1 files. Covers payload parity, segmented control, 409 duplicate field error + recovery, stock cap/low-stock, summary values (`₹900.00` subtotal, `₹850.00` total, 2 items), open/close, Esc, focus restore, focus trap and body lock.
- `npm run build` succeeds (2559 modules, no new dependencies). After build, `public/sitemap.xml` and `vercel.json` were restored with `git checkout --`.
- Full admin suite still has unrelated failures: `Products.test.jsx` 2 (reproduced at `HEAD` in a clean worktree, so pre-existing) and CM6 customer tests 10 (`CustomerDetails` 5, `Customers` 5) from the in-progress CM6 work; none touch the OR1 files.
