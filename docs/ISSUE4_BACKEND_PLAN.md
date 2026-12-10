# Issue #4 — backend hardening plan (CM4)

## Changes
- Shared `src/shared/phone.js` `normalizePhone()`: digits only, last 10 digits (drops `+91`/leading `0`). Used by both validators, `findByPhone`, customer search and manual-order lookup. Phone is still stored in the existing canonical `users.phone` value.
- `migrations/006_customer_phone_unique.sql` (new): generated `users.phone_normalized` (last 10 digits) + partial UNIQUE index `users_phone_normalized_uniq` for `role='customer'`. Starts with a read-only duplicate query; aborts clearly if duplicates remain. No delete/merge.
- `users.validator.js`: address keys are now presence-aware on update (omitted = keep, null/empty = clear).
- `user.repository.js`: address save is a true `INSERT ... ON CONFLICT (user_id, address_type) DO UPDATE` (keeps `id` + `created_at`); customer details summary uses analytics rule `payment_status='paid' AND status<>'cancelled'`; `findByPhone` uses last-10 matching.
- `unique-violation.js`: `23505` mapped to the same 409 `EMAIL_TAKEN`/`PHONE_TAKEN` in create **and** update.
- Manual orders: reuse customer by id with normalised-phone fallback; service enforces non-negative discount/tax/shipping and discount ≤ subtotal. `002_manual_order_fields.sql` already adds all 7 order columns `createManualOrder` writes → **005 not needed**.
- Tests added: `normalizePhone`, 23505 mapping, address upsert/clear, manual-order negative shipping/tax.

## Migration order (backup first)
`pg_dump "$DATABASE_URL" > backup-before-cm4.sql`

Apply only the unapplied files, in this order:
`001_relationship_constraints.sql`, `002_customer_management.sql`, `002_generic_products.sql`, `002_manual_order_fields.sql`, `003_ensure_product_generic_columns.sql`, `006_customer_phone_unique.sql`.

For each file:
```sql
BEGIN;
\i migrations/<file>.sql
ROLLBACK;      -- dry run first
```
Then run it for real, then verify:
```sql
SELECT column_name FROM information_schema.columns
 WHERE table_schema='public' AND table_name='orders'
   AND column_name IN ('billing_address','customer_note','discount','tax','payment_method','payment_reference','shipping_method');
SELECT indexname FROM pg_indexes
 WHERE schemaname='public' AND tablename='users' AND indexname='users_phone_normalized_uniq';
```

## Duplicate-phone cleanup (must run before 006 succeeds)
1. Run the read-only query at the top of `006_customer_phone_unique.sql` (ids + normalised phone only).
2. For each group choose the customer id to keep.
3. `UPDATE public.orders SET user_id = <keep_id> WHERE user_id = <duplicate_id>;`
4. Move/merge addresses, notes and status as needed; deactivate instead of deleting.
5. Give discarded rows a distinct phone, e.g. `phone || '-DUP'`, then re-run step 1 until empty.
6. Re-run 006 inside `BEGIN ... ROLLBACK`, then for real.

## Manual endpoint checks (admin session)
- `POST /api/users` valid → **201**; duplicate email/phone → **409**; no session → **401**; non-admin → **403**.
- `PUT /api/users/:id` valid → **200**; duplicate phone/email → **409**; omit addresses keeps them; send `null` clears; missing id → **404**.
- `GET /api/users` → **200**; `GET /api/users/:id` → **200**/`404`; `GET /api/users/:id/orders` → **200**.
- `POST /api/orders` manual valid → **201**; unknown customer → **404**; bad variant → **400**; discount > subtotal / negative tax or shipping → **400**; non-admin → **403**.
- `GET /api/orders/customers/:id/addresses` → **200**; unknown customer → **404**.

## Test status
`node tests/run.js`: 547 pass, 4 fail (pre-existing `REFRESH_STOCK`/cart-reducer failures), 1 skipped. No new failures.
