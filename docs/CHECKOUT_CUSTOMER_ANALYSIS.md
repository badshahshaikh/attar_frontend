# CHK1 — Checkout does not create a customer record

**Diagnosis only — no code or DB changes made. No secrets in this document.**

## Finding: by design, not a bug

Guest checkout is explicit and intentional. `customer.service.js:414` (`createGuestOrder`) calls `persistOrder(null, …)` (`customer.service.js:160`), and `orderRepository.create` (`customer-order.repository.js:399`) inserts the order with `user_id = NULL` and never writes to `users`. No `findByPhone`/`findByEmail`/`normalizePhone` lookup exists anywhere in the guest checkout path. A customer row is simply never created.

## Trace

**1. Frontend — `src/pages/Checkout/Checkout.jsx`**
- Login is NOT required. `handlePlaceOrder` (line 230) opens the guest form when `!user`; `handleGuestSubmit` (line 178) calls `createGuestOrder({fullName, phone, addressLine, addressLine2, city, state, postalCode, email: optional, source: 'web', items})` → `src/services/customerService.js:128` → `POST /api/customer/orders/guest` (`sendAccount`, `customerService.js:65`, credentials included but no JWT required; route is public, `customer.routes.js:27`, rate-limited 20/15min).
- No customer id is ever sent. Signed-in checkout (`placeOrderOnce`, line 213) sends `addressId`, `contactName: user.fullName`, `contactPhone: user.phone`, items — `userId` comes from the `customer_jwt` cookie server-side (`customer.controller.js:155`), never from the body.
- Field validation: `src/features/checkout/validators/guestCheckoutValidator.js` (full name, phone, address, city, PIN required; email optional).

**2. Backend — `ms_fragrance_backend/src/modules/customer/`**
- `customer.routes.js:27` public `POST /orders/guest` → `customer.controller.js:166` `createGuestOrder` → `customer.service.js:414` `createGuestOrder(payload)` → `persistOrder(null, {address, contactName, contactPhone, notes, source, items})`.
- `persistOrder` (`customer.service.js:160`) recomputes prices/stock, then `orderRepository.create(userId, …)` at line 204 → `customer-order.repository.js:399` `create`: single transaction that locks products, deducts stock, inserts `public.orders` with `user_id = $2` (null for guests) and `order_items`. UserId is null for guests, from `req.customer.id` for signed-in, never from the request body.
- `findByPhone` (`user.repository.js:69`) and `findByEmail` (`user.repository.js:64`) exist but are used only by registration/login; `findCustomerForManualOrder` (`customer-order.repository.js:29`) only by manual orders.

**3. Order buyer columns (`schema.sql:204`, confirmed via `information_schema`)**
- `user_id` NULLABLE, `contact_name` NOT NULL, `contact_phone` NOT NULL, `shipping_address` JSONB NOT NULL (optionally holds `email`), `source` NOT NULL default `'whatsapp'`, plus `billing_address`, `notes`, `payment_*`, `razorpay_*`.
- Yes — the order keeps name, phone, address and optionally email, enough to create a customer later.

**4. Customer creation paths today — all write `public.users`**
- `users.password_hash` NOT NULL (`information_schema`; `schema.sql:78`); `email` nullable but unique (`users_email_key` + `users_email_lower_uniq`); `phone` nullable, NO unique index (migration `006_customer_phone_unique.sql` planned, NOT applied — blocked by 1 duplicate phone group); `status` NOT NULL default `'active'` (check active/inactive); `role` default `'customer'`; NO `source` column on `users`.
  - Storefront registration: `auth.routes.js:39` → `auth.controller.js:89` → `auth.service.js:43` → `user.repository.js:88` `createCustomer`. Password required (`auth.validator.js:62-73`).
  - Admin create: `users.routes.js:21` → `users.controller.js:50` → `CreateCustomerUseCase.js:42` — password optional client-side; when absent it hashes `randomUUID + Date.now()` (unknowable password), email optional, phone required, dupes → 409.
  - Manual order: `customer.service.js:425` `createManualOrder` — reuses an existing customer by id or normalised phone; creates NO `users` row.
- `claimGuestOrders` (`customer-order.repository.js:211`) links past guest orders to an account on register/login (`auth.service.js:64`, `:86`).

**5. Existing data (local DB, read-only counts only)**
- 25 orders total; 12 with `user_id IS NULL` (guest); all 12 have `contact_phone`; 8 of those 12 match an existing customer's normalised phone (also 8 via `shipping_address.phone`); 10 customers total; 1 duplicate phone group.

## Options

| # | Option | Files to change | DB changes | Duplicate / race risk | Privacy impact | Later registration (same phone/email) | Analytics effect | Admin customer totals | Risk to checkout / Razorpay | Effort |
|---|---|---|---|---|---|---|---|---|---|---|
| A | Keep guest checkout; admin "Create customer from order" button on guest orders | Admin Customers UI + new admin endpoint (order → customer); optional frontend button | None strictly (password_hash workaround already exists in admin create; add `users.source` optionally) | None at checkout; admin action sequential; existing 409 dupe handling applies | Minimal — copies data already stored in the order, only when an admin acts | Works today: `claimGuestOrders` on register/login links past guest orders | Unchanged — guests remain excluded (`user_id IS NULL`); `new_customers` counts only `users` rows | Unchanged unless button used | None — checkout and payment untouched | S |
| B | Create customer at checkout, same transaction as order; link order; no login/password; source "checkout" | `customer.service.js` (`createGuestOrder`/`persistOrder`), `customer-order.repository.js` (`create`), new migration | Migration: add `users.source VARCHAR(50)`; optionally make `users.password_hash` nullable (else reuse admin's unknowable-hash workaround). Requires `006` applied first (blocked today by 1 dup phone group) | REAL: parallel checkouts with same phone both pass "no customer" check → both INSERT → 23505 unique violation; needs catch-23505 re-lookup/attach or ON CONFLICT | Stores contact details of buyers who never registered as a customer record (consent/erasure considerations) | Breaks: `register` `findByPhone` → PHONE_TAKEN 409; needs account-claim / set-password flow | `new_customers` rises at checkout; guest orders become attributable; first-time/repeat stats change; backfill decision needed for the 12 existing guests | Customer count grows; guest orders join customers | Extra insert in the checkout transaction; failure mode changes; Razorpay acts on an existing order so payment flow itself is untouched | L |
| C | Create customer only after payment or delivery | `customer.service.js` verifyPayment/markPaid/webhook path | Same as B | Lower than B (webhook serialised per Razorpay order) but still exists | Same as B, narrower (payers only) | Same as B | Customers counted at payment time; unpaid orders stay guest | Grows over time as orders are paid | Couples customer creation to payment verification; needs failure handling | M–L |

## Recommendation

**Option A.** No customer row is created because guest checkout is by design ("no account, no session"; order retained with contact details only) — it is not a missing step or a failing call. Option A adds zero risk to the live checkout/Razorpay flow, needs no schema change, keeps analytics and admin totals stable, and gives admins a supported on-demand path to convert a guest into a customer. Option B is the appropriate follow-up once migration 006 is unblocked (clean the duplicate phone group), an account-claim flow exists, and privacy consent is addressed.

## If approved — exact files and migration

**Option A (recommended, no migration):**
- New admin endpoint + UI action "Create customer from order" on guest orders (create `users` row via the existing unknowable-password pattern, then link `orders.user_id`). Files: admin `users` routes/controller, frontend admin Customers list / order detail.

**Option B (later, if approved):**
- New migration (e.g. `007_customer_checkout_creation.sql`): `ALTER TABLE public.users ADD COLUMN source VARCHAR(50)`, and `ALTER COLUMN password_hash DROP NOT NULL` if a truly password-less customer is desired; run only after `migrations/006_customer_phone_unique.sql` is applied and the duplicate phone group is cleaned.
