## Update — backend hardening for #4 (CM4)

**Done**
- Added one shared `normalizePhone()` (last 10 digits) and reused it in customer create/update, `findByPhone`, search and manual-order customer lookup. Phone is still stored as the admin typed it.
- Added `migrations/006_customer_phone_unique.sql`: generated `phone_normalized` + partial unique index for `role='customer'`, with a read-only duplicate pre-check and a hard guard that aborts while duplicates remain. No rows deleted or merged.
- Address save is now a real upsert on `(user_id, address_type)` (keeps `id`/`created_at`); omitted keys keep the stored address, explicit null clears it.
- `23505` now maps to the same 409 `EMAIL_TAKEN`/`PHONE_TAKEN` in create **and** update.
- Manual orders: reuse customer by id with normalised-phone fallback; service rejects negative discount/tax/shipping and discount > subtotal. `002_manual_order_fields.sql` already covers every column written, so no `005` migration was needed.
- Customer details summary now uses the analytics rule (`paid` and not `cancelled`) in one aggregate query.
- Tests: 547 pass, 4 pre-existing cart-reducer failures, 1 skipped. Added tests for phone normalisation, 409/`23505`, address upsert and manual-order validation.

**Pending**
- Apply migrations in order (backup first): `001_relationship_constraints`, `002_customer_management`, `002_generic_products`, `002_manual_order_fields`, `003_ensure_product_generic_columns`, then `006_customer_phone_unique`.
- Duplicate-phone cleanup before `006` can succeed: local group `9876543210` still has customer ids 14, 15, 16; pick a keeper, re-point orders/addresses, deactivate or re-number the rest. See `docs/ISSUE4_BACKEND_PLAN.md`.
- UI work not done: drawer customer form, `StatusBadge`, list/detail empty states, dedicated customer detail page, mobile layout.

**Decisions**
- Deactivate only (no hard delete); audit log and bulk actions deferred.
- Reuse an existing customer by id first, normalised phone as fallback.

**Next steps**
1. Back up the DB, dry-run each migration with `BEGIN; … ROLLBACK;`, then apply for real.
2. Clean the duplicate phone group, then apply `006` and verify the unique index.
3. Smoke-test `POST/PUT /api/users`, `GET /api/users/:id`, manual `POST /api/orders` and the address endpoint.
