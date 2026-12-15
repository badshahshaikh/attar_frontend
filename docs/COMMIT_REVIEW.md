# REV1 — Review of the last 6 admin UI commits

Read-only review of `deac52e..8d29c5d` (branch `main`). No code, data or history changed.

## 1. Structure notes (judged against this)

1. Frontend: `src/pages` (route screens), `src/features/<domain>` (hooks/validators/constants), `src/services` (HTTP), `src/components/admin` (PageHeader, DataTable, StatusBadge, Modal, Pagination, SearchField, form fields), `src/context`, `src/hooks`, `src/styles/admin` (shared/pages SCSS-era CSS).
2. Tokens live in `src/index.css`: colours, `--radius-sm 2px`, `--admin-radius-sm 4px`, `md 6px`, `lg 8px`, xl 10px, pill, `--admin-space-1..6`, semantic `--admin-{success,warning,danger,info}-*`.
3. Shared admin CSS is split: `components/admin/admin.css` (global shell/table/forms/popup) and `styles/admin/shared/admin-shared.css` (imported per page, so lazy-chunk order matters), plus `styles/admin/pages/*.css` per feature.
4. Admin pages follow: `admin-page` → `PageHeader` → alerts → toolbar/DataTable → modal. Customers/Orders/Returns/Products use DataTable + Pagination; Add/Edit Customer uses shared Modal + section cards.
5. Backend (`ms_fragrance_backend/src`): per-domain `modules/<domain>` with routes → controller → application use-case → repository/query-builder/mapper, validator, upload, DI container; cross-cutting `core`, `infrastructure`, `shared`, `composition`; migrations in `migrations/`; tests in `tests/run.js`.
6. All six commits are frontend design-only (JSX/CSS); no backend, migrations, config, docs or tests were touched.
7. Hand-rolled dialogs are multiplying: `.admin-popup-*` (Modal), `.admin-modal-*` (Products/SEO confirm), `.order-modal-*` (Orders detail, both Returns modals).
8. Toolbars are now visually aligned (40px controls, labels, chevrons) but assemble different primitives per page.

## 2. Per-commit verdict

| Commit | What it does | Files | Verdict |
|---|---|---|---|
| `deac52e` | z-index 100→600 for overlays, removes duplicate hamburger CSS, higher specificity | 4 | **GOOD** — correct, well-commented bug fix |
| `6aa6640` | toolbar alignment + select chevrons + Columns popover redesign | 5 | **OK WITH FIXES** — dead fixed widths, copied chevron blocks |
| `10b6342` | mobile toolbars, order-detail status card, invoice button cleanup | 6 | **OK WITH FIXES** — good compaction; dialog a11y gap |
| `4e7a51b` | shared `SearchField` + large ProductFormFields/ProductForm redesign | 13 | **OK WITH FIXES** — best reuse, but scope/message mismatch, CSS duplication |
| `d8dc881` | Footer Settings redesigned into numbered section cards | 2 | **OK WITH FIXES** — good layout, no tests, duplicated section CSS |
| `8d29c5d` | unify section/input radii to 4px on product + footer forms | 2 | **OK WITH FIXES** — narrow, but now diverges from shared 8px sections |

## 3. Findings

| ID | Sev | Commit | file:line | Category | Problem | Fix | Effort |
|---|---|---|---|---|---|---|---|
| F1 | High | 10b6342 | `styles/admin/pages/orders.css:138`, `Orders.jsx:474`, `components/ReturnDetailsModal.jsx:44`, `CreateReturnModal.jsx:38` | A11y/duplication | Orders/Returns dialogs are custom overlays: no Esc, no focus trap, no scroll lock, no focus restore; duplicated close/markup | Use shared `Modal.jsx` (or extract `AdminDialog`) for all three; keep layout in body | M |
| F2 | Med | deac52e | `components/admin/admin.css:1534-1594`, `styles/admin/shared/admin-shared.css:106-110` | Duplication | `.admin-modal-*` is declared twice with different radius/padding; appearance depends on lazy CSS order | Delete the `admin-shared.css` copy, keep one owner | S |
| F3 | Med | 6aa6640/10b6342 | `admin.css:1792`, `orders.css:68,248`, `returns.css:364` | Duplication | Four copies of “select + absolute chevron” (`admin-select-wrap`, `order-`, `order-status-`, `returns-`) + dead `.order-filter--* select{width}` | One `SelectField`/`admin-select-wrap` in shared CSS and component | M |
| F4 | Med | 4e7a51b/d8dc881/8d29c5d | `ProductForm.css:1-107`, `FooterSettings.css:1-96`, `admin.css:938-1010` | Duplication/consistency | Section-card CSS is copy-pasted twice; radius 4px here vs shared 8px, CSS counters here vs hardcoded `1..4` in `CustomerForm.jsx:295,445,472,506` | Extract shared `FormSection` + tint modifiers; pick one radius token | M |
| F5 | Med | 10b6342/4e7a51b | `Customers.jsx:194-218,237-263` | Duplication | Desktop status toolbar and mobile status toolbar are two copies; search exists both in DataTable and the mobile block | Extract `CustomersToolbar` used by both branches | S |
| F6 | Med | 4e7a51b | `DataTable.jsx:88-97` vs `Orders.jsx:417-420`, `Products.jsx:271-274`, `ReturnsToolbar` callers | Behaviour | Search is debounced (300ms) only on Customers; Orders/Products/Returns fire a request per keystroke | Add debounce prop to `SearchField` and use it on every page | S |
| F7 | Med | 4e7a51b | `ProductFormFields.jsx:14-29` | Placement | Presentational field component calls the API directly and `console.error`s; no service/hook layer | Move catalog fetch to `services` + `useProductCatalog` hook (or accept data as props) | M |
| F8 | Low | 10b6342 | `Orders.jsx:540,563`, `FooterSettings.jsx:50-51,69` | A11y | Success/validation messages are plain divs (no `role="status"`/`alert`/`aria-live`), so they are not announced | Add `role`/`aria-live` matching `admin-alert-success` usage in Customers | S |
| F9 | Low | 4e7a51b/d8dc881 | `ReturnsPagination.jsx`, `pages/Admin/Orders.css`, `styles/admin.scss`, `_*.scss`, `ReturnsToolbar.jsx:26`, `orders.css:208` | Cleanup | Unused component/CSS files and classes (`.admin-select`, `.order-modal-badges`) left behind | Remove after a grep check; no imports found | S |
| F10 | Low | — | `returns.css:104`, `returns.css:76`, `Customers.css:235` | Sizes | Text below 12px (`.68rem`≈10.9px, `.72rem`≈11.5px); many `.75rem` exactly 12px | Raise to ≥`.75rem` and tokenise | S |
| F11 | Low | 4e7a51b/d8dc881 | `ProductForm.css:58-68`, `FooterSettings.css:50-54` | Semantics | “Fragrance & sizes” and “Footer Links” use the danger (red) tint, which reads as error | Use accent/neutral tints for non-destructive groups | S |
| F12 | Low | 6aa6640 | `orders.css:54-60,98-104` | Responsive | Hard-coded 176/196px wrap widths; breakpoints are mixed 600/640/700/900 across the same toolbar family | Use `min/max` in `ch` or shared breakpoints; keep 100% under 900 | S |
| F13 | Low | d8dc881 | `pages/Admin/FooterSettings.jsx` (no test file) | Tests | 342-line rewrite has no test; only the untouched hook is covered indirectly | Add form/JSON-editor render+save tests | M |

## 4. Screen consistency

| Screen | Matches admin pattern | Main gap | Better reference |
|---|---|---|---|
| Customers list | Yes | Mobile toolbar duplicates desktop controls (F5) | Itself (debounced search, sort, columns, shared pagination) |
| Orders list | Partly | Immediate search, no sort/columns, bespoke toolbar wrapper | Customers |
| Orders detail modal | No | Third dialog implementation without Esc/focus trap (F1) | Shared `Modal` (CustomerForm / ManualOrderModal) |
| Returns list + modals | Partly | Two bespoke modals, immediate search | Customers + shared `Modal` |
| Products list | Partly | Nested toolbar, no sort/columns, old `.admin-modal` confirm without Esc | Customers |
| Add/Edit Product | Partly | Duplicated section CSS, 4px vs 8px, direct fetch in fields | CustomerForm sections + SEO form a11y |
| Footer Settings | Partly | Duplicated section CSS, no tests, unannounced alerts | ProductForm visually; SEO Settings behaviourally |
| SEO Settings | Yes | Squarer 2px card style is its own language | Keep as a11y reference (Esc, focus, field errors) |
| Dashboard | n/a | Not in these commits | — |

## 5. Done well

- The z-index/hamburger fix is surgical and explains the lazy-CSS failure mode.
- `SearchField` genuinely removes four hand-built search boxes and keeps markup/ids/clear button consistent.
- Toolbar controls now share 40px height, labels, focus rings and chevron affordance.
- The order-detail status card and invoice row are much calmer and better grouped than before.
- Product/Footer forms are easier to scan (grouped sections, sticky actions, mobile single column).

## 6. Fix order (one task each)

1. Dialog consolidation: move Orders detail + both Returns modals to shared `Modal`; add Esc/focus/scroll-lock tests.
2. Delete the duplicate `.admin-modal-*` block from `admin-shared.css`; verify Products/SEO confirm dialogs.
3. Add shared `SelectField` (+ CSS) and replace the four wrap/chevron copies; delete dead width rules.
4. Add shared `FormSection`/counter/tint styles; move product/footer section CSS into it; unify radius.
5. Extract `CustomersToolbar` for desktop/mobile; remove duplication.
6. Add `debounceMs` to `SearchField`; use on Orders/Products/Returns.
7. Move catalog fetching out of `ProductFormFields` into a service + hook.
8. Add `role`/`aria-live` to success and validation messages (Orders, Footer, JSON editor).
9. Raise sub-12px text and replace danger tints on fragrance/links sections.
10. Delete dead files/classes; add FooterSettings + SearchField/SelectField tests; rerun build and suites.

## 7. Safe to leave as is

- `.agent-bridge.md` working-tree change and untracked `docs/CHECKOUT_CUSTOMER_ANALYSIS.md` are outside these commits.
- `public/sitemap.xml` and `vercel.json` are restored to HEAD after build.
- Pre-existing failures: Products bulk-delete (2) and cart REFRESH_STOCK (4) are unrelated to these commits.
- `.admin-search` legacy CSS was fully removed — no leftovers.
- Backend/migration state is untouched; pre-existing 002 migration numbering clash is out of scope here.
- Products/SEO confirm dialogs still work; consolidate them in task 1–2 rather than hot-fixing.
