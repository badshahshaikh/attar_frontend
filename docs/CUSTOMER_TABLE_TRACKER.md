# CUSTOMER TABLE TRACKER — Task CU2

Source of truth for the Customers table toolbar, common pagination and the Add/Edit Customer pop-up. **UI only**: no API contract, query-param, validator, backend or migration changes. Phase A lifted. Fake data only (`ZZ Test ...`). Not posted to GitHub.

## Step 1 — files traced (read-only)

### Customers list

| Layer | File | Lines | CSS it uses | Shared pieces reused |
|---|---|---|---|---|
| Page | `src/pages/Admin/Customers.jsx` | 393 | `./Customers.css` (import line 8) | `PageHeader`, `DataTable`, `Modal`, `CustomerForm`, `StatusBadge` |
| State/load | `src/pages/Admin/Customers.jsx` | 35-105 | — | `fetchCustomers` (`src/services/adminUserService.js`) |
| Columns | `src/pages/Admin/Customers.jsx` | 146-186 | `.customer-cell*`, `.customer-avatar-small` (`Customers.css:3-55`) | `StatusBadge` |
| Mobile cards | `src/pages/Admin/Customers.jsx` | 208-281 | `.customer-cards`, `.customer-card*` (`Customers.css:181-264`) | `CustomerForm` + `Modal` (283-302) |
| Toolbar | `src/pages/Admin/Customers.jsx` | 190-206 | `.admin-toolbar`, `.admin-field` (`admin.css:480-508, 743-749`) | native `select` |
| Table | `src/components/admin/DataTable/DataTable.jsx` | 431 | `admin.css` table rules 510-613, 1272-1277; **toolbar/sort/columns/page-size styles only in dead SCSS** | `PageHeader`, `StatusBadge`, local column visibility |
| Search | `src/components/admin/DataTable/DataTable.jsx` | 248-268 | `.admin-data-table-search` **only in dead `src/styles/admin/_table.scss:79-98`** | debounce 300 ms (52) |
| Columns picker | `src/components/admin/DataTable/DataTable.jsx` | 270-291 | `.admin-data-table-columns` **only in dead `_table.scss:100-131`** | native `<details>` |
| Sortable headers | `src/components/admin/DataTable/DataTable.jsx` | 146-190 | `.admin-table-sort` **only in dead `_table.scss:47-70`**; base `th` `admin.css:527-533` | button + `aria-sort` |
| Pagination | `src/components/admin/DataTable/DataTable.jsx` | 192-227 | `.admin-data-table-pagination` (`admin.css:1318-1320`) + dead `_table.scss:133-154` | page-state props |
| Page CSS | `src/pages/Admin/Customers.css` | 264 | customer list/detail/card classes | tokens only |
| Shared CSS | `src/components/admin/admin.css` | 1482 | table/toolbar/form/popup/status | loaded by `AdminLayout.jsx:19` |
| Dead CSS | `src/styles/admin/_table.scss`, `_pagination.scss` | 197, 14 | — | **not imported** (`src/styles/admin.scss` has no importer) |

### Add/Edit Customer pop-up

| Layer | File | Lines | CSS it uses | Shared pieces reused |
|---|---|---|---|---|
| Trigger | `src/pages/Admin/Customers.jsx` | 314-317 (desktop), 216-219 (mobile), 178-182 (row Edit) | `.btn` | — |
| Shell | `src/components/admin/Modal.jsx` | 120-167 | `.admin-popup*` (`admin.css:1334-1452`) | focus trap/Esc/body lock/dirty confirm |
| Form | `src/components/admin/CustomerForm.jsx` | 288-511 | `.admin-form`, `.admin-form-grid`, `.admin-field*` (`admin.css:717-789`) | validation + 409 mapping 92-103 |
| Modal usage | `src/pages/Admin/Customers.jsx` | 371-390 (also 283-302 mobile) | pop-up shell | `CustomerForm` via ref `requestSubmit` |
| Details reuse | `src/pages/Admin/CustomerDetails.jsx` | 190-207 | same | same `CustomerForm` + `Modal` |
| CSS | `src/components/admin/admin.css` | 717-789 (form), 1334-1452 (popup) | double card | tokens |

### Create-order pop-up (visual reference)

| Layer | File | Lines | Notes |
|---|---|---|---|
| Modal | `src/pages/Admin/components/ManualOrderModal.jsx` | 487-1060 | shared `Modal size="wide"` + `bodyClassName="order-popup-body"` + `footer={null}` |
| Shell | `src/components/admin/admin.css` | 1334-1452 | `.admin-popup--wide` 1080px, 90vh, sticky header/footer, body-only scroll |
| Layout | `src/styles/admin/pages/orders.css` | 340-484, 952-1044 | `.order-popup` two columns, numbered `.order-card`, `.order-field`, 44px inputs, sticky summary |

## Pagination inventory

| Page | Implementation | file:line | UI today | Page size | First/Last |
|---|---|---|---|---|---|
| Customers | `DataTable` built-in `paginationState` | `DataTable.jsx:192-227` via `Customers.jsx:352-367` | count + page + First/Prev/Next/Last, no page numbers | select 10/25/50 | yes |
| Customer details (order history) | `DataTable` built-in `paginationState` | `DataTable.jsx:192-227` via `CustomerDetails.jsx:260-272` | same, no size change | API `limit` | yes |
| Orders | custom node | `Orders.jsx:457-463` | Previous · Page X of Y · Next | fixed 10 | no |
| Products | custom node | `Products.jsx:308-314` | Previous · Page X of Y · Next | fixed 10 | no |
| Returns | `ReturnsPagination` | `components/ReturnsPagination.jsx:5-29` via `Returns.jsx:560-567` | Previous · Page X of Y · Next, only when >1 page | fixed 10 | no |
| Brands | none (loads all) | `Brands.jsx:158-196` | none | — | — |
| Categories | none (loads all) | `Categories.jsx:152-190` | none | — | — |
| SEO settings | none (client list) | `SeoSettings.jsx` | none | — | — |
| Storefront | `.pagination-container` | `ProductGrid.jsx:14` | out of admin scope | — | — |
| Dead | `_pagination.scss` | `src/styles/admin/_pagination.scss:1-14` | never imported | — | — |

**Best existing:** the `DataTable` built-in server pagination (`src/components/admin/DataTable/DataTable.jsx:192-227`) — it is the only one with a rows-per-page select, total count and First/Last. It becomes the common `Pagination` component; Orders/Products/Returns then swap their local prev/next markup for it.

## Problems confirmed in code

| ID | Problem | How found | Cause (file:line) |
|---|---|---|---|
| CUS-01 | Search is a bare native input with a truncated placeholder and a plain "Clear" button. | Code read; active CSS missing | `DataTable.jsx:250-268`; `.admin-data-table-search` styles live only in the unused `_table.scss:79-98`; Customers placeholder 34 chars at `Customers.jsx:338` |
| CUS-02 | Toolbar labels use three different sizes (.8rem / .75rem / 12px). | Grep | `admin.css:487-490` (.8rem), `admin.css:642-645` (.75rem), dead `_table.scss:84-87` (.75rem) |
| CUS-03 | "Columns" is a native `<details>` popover; no Esc/outside-close, unstyleable closed state on some browsers. | Code read | `DataTable.jsx:270-291`; styles only in dead `_table.scss:100-131` |
| CUS-04 | Sort headers ("Orders", "Total spent", "Joined") do not look like the other uppercase headers: button gets UA font/border/background because `.admin-table-sort` is not in active CSS. | Code read; dead-SCSS trace | `DataTable.jsx:175-183`; `admin.css:527-533` styles `th` only; `_table.scss:47-70` unused |
| CUS-05 | "Rows per page" select and "10 records · Page 1 of 1" sit flush with the buttons on the Customers table; other pages use a different `.admin-pagination` bar. | Code read; dead-SCSS trace | `DataTable.jsx:201-225`; `.admin-data-table-pagination` has margin only (`admin.css:1318-1320`); `_table.scss:133-154` unused; `.admin-pagination` `admin.css:702-715` used only by Orders/Products/Returns |
| CUS-06 | Add/Edit form is a bordered, shadowed card inside the modal body → double border; 20/18px grid gaps + 1.25rem field margin; effectively one column because name/phone/email/address/notes all span the grid. | Code read; geometry | `.admin-form` `admin.css:717-724` inside `.admin-popup-body` padding `admin.css:1400-1404`; gaps `admin.css:737-749`; wide fields `CustomerForm.jsx:296,314,333,440,498` |
| CUS-07 | Modal uses the default 560px drawer, primary actions only in the footer; no section cards/sticky body pattern from Create order. | Code read | `Customers.jsx:372-381`, `CustomerDetails.jsx:190-199`; reference `ManualOrderModal.jsx:487-505` |

## Plan

### Will change
- **New** `src/components/admin/Pagination/Pagination.jsx` — reusable `page/pageSize/total/onPageChange/onPageSizeChange/pageSizeOptions/loading/itemLabel`; summary, rows-per-page, First/Prev/number list with ellipsis/Next/Last, 36px buttons, aria labels/current, mobile "Page X of Y".
- `src/components/admin/DataTable/DataTable.jsx` — render `Pagination` for `paginationState`; search icon + clear; real Columns popover (Esc/outside); toolbar-end slot; keep `pagination` node prop; keep sort keys/params.
- `src/components/admin/admin.css` — active styles for toolbar/search/columns/sort/pagination/form sections/44px popup inputs.
- `src/pages/Admin/Customers.jsx` — one-row toolbar (search via DataTable, status select, Columns, count), `paginationItemLabel`, wide modal, no inner card.
- `src/components/admin/CustomerForm.jsx` — section cards Basic/Billing/Shipping/Notes, 2-col desktop → 1-col mobile, tighter gaps, inline + 409 errors preserved, "Same as billing", omitted/null address semantics untouched.
- `src/pages/Admin/Customers.css` — customer-specific toolbar/card tweaks only.
- Migrations (drop-in node swap): `Orders.jsx`, `Products.jsx`, `Returns.jsx` → `Pagination`.
- Tests: new `Pagination.test.jsx`; update `DataTable.test.jsx`, `Customers.test.jsx`, `CustomerForm.test.jsx`; run Orders/Products/Returns/CustomerDetails.
- `docs/CUSTOMER_TABLE_TRACKER.md`.

### Reuse as is
- `Modal.jsx` (wide/body/footer/dirty/focus/Esc), `StatusBadge`, `PageHeader`, `AdminLayout`, `src/index.css` tokens.
- `adminUserService` contracts (`fetchCustomers` page/limit/search/status/sortBy/sortDirection, create/update payloads).
- Create-order pop-up and its `.order-*` CSS.

### Do not touch
- Backend, validators, migrations, API payloads/query params.
- `ReturnsPagination.jsx` (becomes unused only if Returns migrates cleanly; do not delete).
- Dead CSS: `src/pages/Admin/Orders.css`, `src/styles/admin.scss` + partials. Report, do not delete.
- Non-drop-in pages (Brands/Categories/SEO have no server pagination).

## Checklist

- [ ] 1. Discovery + this tracker.
- [ ] 2. Common `Pagination` + Customers + migrate Orders/Products/Returns one by one, tests after each.
- [ ] 3. Customers toolbar (icon search/clear, 40px controls, Columns popover, count) + header/sort/right-aligned numeric styling.
- [ ] 4. Add/Edit pop-up: wide shared Modal, no inner card, Basic/Billing/Shipping/Notes cards, 2-col, 44px, inline/409 errors, dirty confirm, Esc.
- [ ] 5. Pagination/columns/sort/modal tests; `npm run build`; restore `sitemap.xml`/`vercel.json`; 390/1440 no horizontal scroll; fonts ≥12px.
- [ ] 6. Report + `.agent-bridge.md` CU2 STATUS.

## Verification notes

- Local DB still lacks order/customer migrations, so all interaction checks use mocked services and fake `ZZ Test ...` data; no rows will be created.
- `public/sitemap.xml` and `vercel.json` are regenerated by `npm run build` and restored to HEAD afterwards.
- Leftover files will be listed here and not deleted.
