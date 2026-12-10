# Customer Management — Audit Report

## (a) Criterion Status Table

| Criterion | Status | Evidence | How to test by hand | Expected result |
|-----------|--------|----------|---------------------|-----------------|
| A.1 Auto ID | WORKS | users.id BIGINT IDENTITY (schema.sql:75) | POST /api/users, inspect id | Auto-incremented integer |
| A.2 Full name | WORKS | users.full_name (schema.sql:80); validator requireFullName (users.validator.js:54) | Create with name | Name stored and returned |
| A.3 Phone | WORKS | users.phone (schema.sql:81); requirePhone (users.validator.js:24) | Create with phone | 10-digit phone stored |
| A.4 Optional email | WORKS | users.email nullable (schema.sql:77); optionalEmail (users.validator.js:19) | Create without email | null stored, no error |
| A.5 Alternate phone | WORKS | users.alternate_phone (schema.sql:82) | Create with alt phone | Stored |
| A.6 Billing/shipping address | PARTLY | addresses table with address_type (schema.sql:180-200); saveManagementAddress (user.repository.js:8-44) | Create with addresses | Addresses saved but only one per type (billing/shipping); no line2/country in admin form shipping? Actually form has both. |
| A.7 City/state/country/PIN | WORKS | addresses columns (schema.sql:185-192); validateAddress (users.validator.js:70-87) | Create with address | All fields stored |
| A.8 Notes | WORKS | users.customer_notes (schema.sql:83); optionalText (users.validator.js:64) | Create with notes | Stored |
| A.9 Status active/inactive | WORKS | users.status CHECK (schema.sql:84); validator (users.validator.js:96) | Create with inactive | Stored; filter works |
| A.10 Created/updated dates | WORKS | created_at, updated_at (schema.sql:86-87) | Create then update | Both timestamps present |
| B.1 Pagination | WORKS | findAllCustomers (user.repository.js:226-275); frontend DataTable (Customers.jsx:228) | Load customers page | Paginated results |
| B.2 Search name/phone/email | WORKS | findAllCustomers ILIKE (user.repository.js:231-242) | Search "ZZ" | Matching rows returned |
| B.3 Filters | WORKS | status filter (users.validator.js:126-135); frontend select (Customers.jsx:244) | Filter by inactive | Only inactive shown |
| B.4 Sort by name/created date | WORKS | sortBy handling (user.repository.js:250-251); frontend (Customers.jsx:40-41) | Sort by name asc | Sorted correctly |
| B.5 Details view | WORKS | findCustomerDetailsById (user.repository.js:137-165); modal (Customers.jsx:270-331) | Click customer name | Modal with info |
| C.1 Edit customer | WORKS | updateCustomer (user.repository.js:111-135); UpdateCustomerUseCase (UpdateCustomerUseCase.js:4-34) | Edit and save | Updated in DB |
| C.2 Validation | WORKS | validateUpdateCustomer (users.validator.js:122-124); frontend CustomerForm (CustomerForm.jsx:46-90) | Submit invalid | 400 error shown |
| D.1 Info/contacts/addresses | WORKS | toCustomerDetails (user.mapper.js:40-49); modal (Customers.jsx:281-292) | Open details | All fields shown |
| D.2 Total orders/value | WORKS | findCustomerDetailsById COUNT/SUM (user.repository.js:139-140) | Open details with orders | Counts shown |
| D.3 Order history | WORKS | findCustomerOrders (user.repository.js:167-180); modal table (Customers.jsx:302-326) | Open details | Order list with pagination |
| D.4 Created date | WORKS | registeredAt (user.mapper.js:18) | Open details | Date shown |
| E.1 Customer with 0 orders | WORKS | LEFT JOIN in findCustomerDetailsById (user.repository.js:142) | Create customer, check details | orderCount=0 |
| E.2 One customer many orders | WORKS | orders.user_id FK (schema.sql:207) | Manual order with customer | Orders linked |
| E.3 Manual and storefront customers | WORKS | role='customer' for both; auth registration creates customer | Register + admin create | Both in users table |
| E.4 Reuse customer for new orders | WORKS | createManualOrder uses findCustomerForManualOrder | Manual order modal | Customer selectable |
| E.5 Duplicate handling by phone/email | WORKS | findByPhone/findByEmail in CreateCustomerUseCase (CreateCustomerUseCase.js:29-40); UpdateCustomerUseCase (UpdateCustomerUseCase.js:9-20) | Create duplicate | 409 returned |
| F.1 Create API | WORKS | POST /api/users (users.routes.js:21) | POST with payload | 201 response |
| F.2 List API | WORKS | GET /api/users (users.routes.js:18) | GET | Paginated list |
| F.3 Get API | WORKS | GET /api/users/:id (users.routes.js:24) | GET by id | Customer details |
| F.4 Update API | WORKS | PUT /api/users/:id (users.routes.js:25) | PUT | Updated customer |
| F.5 Search API | WORKS | search param (users.validator.js:129) | GET ?search= | Filtered results |
| F.6 Order history API | WORKS | GET /api/users/:id/orders (users.routes.js:23) | GET | Paginated orders |
| F.7 Admin-only | WORKS | authenticate + requireRole('admin') (users.routes.js:18-25) | Non-admin request | 403 |
| F.8 Storefront compatibility | WORKS | Guest orders use null user_id (customer.service.js:405); analytics exclude guests (analytics.repository.js:422) | Place guest order | Order created with null user_id |

## (b) Working / Not Working / Missing

### Working
- Admin CRUD for customers (create, list, get, update)
- Pagination, search, filters, sorting
- Customer details with order summary and history
- Duplicate detection by phone and email (code-level)
- Guest orders with null customer_id
- Analytics excludes guests (user_id IS NOT NULL)
- Admin-only route protection

### Not Working
- Manual order creation fails: orders table missing billing_address, discount, tax, customer_note, payment_method, payment_reference, shipping_method columns (only notes, shipping_address exist)
- Phone duplicate protection is code-only; no unique index on phone (DB has users_email_lower_uniq but no phone equivalent)
- findByPhone uses regex on raw phone strings; may miss normalized duplicates
- Billing/shipping addresses stored via addresses table but only one per type enforced by unique index; update path deletes+recreates

### Missing
- No DELETE customer endpoint
- No unique index on phone at DB level
- No phone normalization stored (stored raw)
- No customer order value aggregation in analytics for manual customers
- No audit log for customer changes
- No bulk operations

## (c) DB/Migration Gaps

Columns used by code but potentially missing from DB:
- orders.billing_address (used in createManualOrder) — MISSING from actual DB
- orders.discount (used in createManualOrder) — MISSING
- orders.tax (used in createManualOrder) — MISSING
- orders.customer_note (used in createManualOrder) — MISSING
- orders.payment_method (used in createManualOrder) — MISSING
- orders.payment_reference (used in createManualOrder) — MISSING
- orders.shipping_method (used in createManualOrder) — MISSING

Duplicate protection:
- Email: DB-level unique index users_email_lower_uniq EXISTS
- Phone: NO DB-level unique index; only code-level checks
- Existing duplicate phones: 1 group (count only, no personal data)
- Existing duplicate emails: 0

Migration to add: 003_add_order_columns.sql would add billing_address JSONB, discount NUMERIC, tax NUMERIC, customer_note TEXT, payment_method VARCHAR, payment_reference TEXT, shipping_method TEXT to orders table.

## (d) Design Problems (ranked)

### High
1. CustomerForm is a modal with 760px max-width but contains 2 full address fieldsets (billing + shipping) each with 6 fields — too cramped at 390px. Effort: M
2. Status badge uses plain span with "status" class instead of StatusBadge component used elsewhere. Effort: S
3. No empty state illustration or helpful message when no customers. Effort: S

### Medium
4. Customer details modal uses inline grid (customer-detail-grid) instead of shared modal section pattern used in Orders/Returns. Effort: M
5. Table has no horizontal scroll wrapper at 390px — columns will overflow. Effort: S
6. Font sizes: legend uses .9rem, some labels use .75rem — below 12px minimum in places. Effort: S

### Low
7. Inconsistent spacing: customer-detail-grid uses gap 4px 20px vs admin pages using admin-space tokens. Effort: S
8. No loading skeleton in details modal (just text). Effort: S

## (e) Suggested Order of Work (3 steps)

Step 1: Fix DB schema — add missing orders columns (billing_address, discount, tax, customer_note, payment_method, payment_reference, shipping_method) via migration 003. Add unique index on normalized phone.

Step 2: Fix frontend design — refactor CustomerForm to use shared components, add StatusBadge, fix responsive layout, add proper empty/loading states.

Step 3: Add missing features — DELETE endpoint, phone normalization, audit logging, bulk operations.

## (f) GitHub Comment (max 20 lines)

Done: Admin customer CRUD with pagination, search, filters, sorting, details view, order history, duplicate detection (phone/email), guest order compatibility, analytics guest exclusion.

Open: (1) Manual orders fail — orders table missing billing_address/discount/tax/customer_note/payment_method/payment_reference/shipping_method columns. (2) Phone duplicate protection is code-only, no DB unique index; 1 existing duplicate phone group. (3) Design inconsistencies: CustomerForm too cramped on mobile, no StatusBadge, no empty state. (4) Missing: DELETE endpoint, phone normalization, audit log.

Test row created: "ZZ Test Customer Updated" (id=17, phone=9000000001) — please delete.
EOF