-- 012b_drop_global_uniques.sql — PHASE B: run LATER, separately from 012.
-- P0-11 phase B (docs/MULTITENANT_P0_PLAN.md).
--
-- Drops the OLD global uniques that 012's composite indexes replace.
-- Run ONLY after: 011 + 012 applied, the P0-11 code commit deployed
-- (ON CONFLICT targets retargeted to the composites), smoke checks green,
-- and a fresh backup taken. See docs/MIGRATION_RUNBOOK_P0.md for order.
--
-- Constraint-backed uniques must be dropped with DROP CONSTRAINT (plain
-- DROP INDEX fails on them); partial expression indexes use DROP INDEX.
-- customer_wishlist's global PRIMARY KEY is swapped for the composite
-- PK last (nothing references the wishlist PK, but verify FKs first —
-- the verification SELECTs in the runbook cover this).
-- Idempotent (IF EXISTS). No transaction wrapper in this file.
-- ROLLBACK for every statement is included as a comment directly below it;
-- uncommenting the matching rollback block restores the global unique.

-- website_settings_setting_key_key  ->  website_settings_store_key_uniq (012)
ALTER TABLE public.website_settings DROP CONSTRAINT IF EXISTS website_settings_setting_key_key;
-- ROLLBACK: ALTER TABLE public.website_settings ADD CONSTRAINT website_settings_setting_key_key UNIQUE (setting_key);

-- products_sku_lower_uniq + products_sku_unique_idx  ->  products_store_sku_*_uniq (012)
DROP INDEX IF EXISTS public.products_sku_lower_uniq;
-- ROLLBACK: CREATE UNIQUE INDEX products_sku_lower_uniq ON public.products (LOWER(sku)) WHERE sku IS NOT NULL;
DROP INDEX IF EXISTS public.products_sku_unique_idx;
-- ROLLBACK: CREATE UNIQUE INDEX products_sku_unique_idx ON public.products (sku) WHERE sku IS NOT NULL AND sku <> '';

-- users_email_key / users_username_key (constraints)  ->  users_store_*_uniq (012)
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_email_key;
-- ROLLBACK: ALTER TABLE public.users ADD CONSTRAINT users_email_key UNIQUE (email);
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_username_key;
-- ROLLBACK: ALTER TABLE public.users ADD CONSTRAINT users_username_key UNIQUE (username);
DROP INDEX IF EXISTS public.users_email_lower_uniq;
-- ROLLBACK: CREATE UNIQUE INDEX users_email_lower_uniq ON public.users (LOWER(email)) WHERE email IS NOT NULL;
DROP INDEX IF EXISTS public.users_phone_normalized_uniq;
-- ROLLBACK: CREATE UNIQUE INDEX users_phone_normalized_uniq ON public.users (phone_normalized) WHERE role = 'customer' AND phone_normalized IS NOT NULL;

-- brands_name_key / categories_name_key  ->  *_store_name_uniq (012)
ALTER TABLE public.brands DROP CONSTRAINT IF EXISTS brands_name_key;
-- ROLLBACK: ALTER TABLE public.brands ADD CONSTRAINT brands_name_key UNIQUE (name);
ALTER TABLE public.categories DROP CONSTRAINT IF EXISTS categories_name_key;
-- ROLLBACK: ALTER TABLE public.categories ADD CONSTRAINT categories_name_key UNIQUE (name);

-- orders_order_number_key / returns_return_number_key  ->  *_store_*_uniq (012)
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_order_number_key;
-- ROLLBACK: ALTER TABLE public.orders ADD CONSTRAINT orders_order_number_key UNIQUE (order_number);
ALTER TABLE public.returns DROP CONSTRAINT IF EXISTS returns_return_number_key;
-- ROLLBACK: ALTER TABLE public.returns ADD CONSTRAINT returns_return_number_key UNIQUE (return_number);

-- seo_settings_route_path_key  ->  seo_settings_store_route_uniq (012)
ALTER TABLE public.seo_settings DROP CONSTRAINT IF EXISTS seo_settings_route_path_key;
-- ROLLBACK: ALTER TABLE public.seo_settings ADD CONSTRAINT seo_settings_route_path_key UNIQUE (route_path);

-- addresses_one_default / addresses_one_admin_type  ->  addresses_store_* (012)
DROP INDEX IF EXISTS public.addresses_one_default;
-- ROLLBACK: CREATE UNIQUE INDEX addresses_one_default ON public.addresses (user_id) WHERE is_default;
DROP INDEX IF EXISTS public.addresses_one_admin_type;
-- ROLLBACK: CREATE UNIQUE INDEX addresses_one_admin_type ON public.addresses (user_id, address_type) WHERE address_type IS NOT NULL;

-- customer_cart_items_user_id_product_id_size_key  ->  customer_cart_items_store_uniq (012)
ALTER TABLE public.customer_cart_items DROP CONSTRAINT IF EXISTS customer_cart_items_user_id_product_id_size_key;
-- ROLLBACK: ALTER TABLE public.customer_cart_items ADD CONSTRAINT customer_cart_items_user_id_product_id_size_key UNIQUE (user_id, product_id, size);

-- customer_wishlist PK swap (global PK -> composite PK; 012 already added
-- customer_wishlist_store_uniq as a unique index backstop).
ALTER TABLE public.customer_wishlist DROP CONSTRAINT IF EXISTS customer_wishlist_pkey;
ALTER TABLE public.customer_wishlist ADD PRIMARY KEY (store_id, user_id, product_id);
-- ROLLBACK: ALTER TABLE public.customer_wishlist DROP CONSTRAINT IF EXISTS customer_wishlist_pkey;
-- ROLLBACK: ALTER TABLE public.customer_wishlist ADD PRIMARY KEY (user_id, product_id);
