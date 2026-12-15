-- 012_per_store_uniques.sql
-- P0-11 phase A (docs/MULTITENANT_P0_PLAN.md): per-store unique indexes.
--
-- ADDITIVE ONLY: every statement creates a NEW composite unique index
-- beside the existing global one. Nothing is dropped here — dropping the
-- globals is migration 012b (phase B, run later in its own window).
--
-- Prerequisites: 011 applied (store_id NOT NULL + backfilled). Apply this
-- BEFORE deploying the P0-11 code commit that retargets ON CONFLICT
-- clauses to these composites (settings upsert, addresses upsert).
-- WARNING: products_store_slug_uniq fails if duplicate slugs exist within
-- one store — run the slug duplicate check in MIGRATION_RUNBOOK_P0.md
-- first and resolve duplicates manually (never auto-rename URLs).
-- Plain CREATE INDEX takes a brief write lock per table; run low-traffic.
-- Idempotent (IF NOT EXISTS). No transaction wrapper in this file.
--
-- Audited and deliberately unchanged (already parent-scoped or platform-
-- global by design): return_items UNIQUE(return_id, order_item_id),
-- return_refunds UNIQUE(return_id), stores.slug, store_domains.host, all
-- identity PRIMARY KEYs except customer_wishlist (handled in 012b).

-- website_settings: was UNIQUE(setting_key)
CREATE UNIQUE INDEX IF NOT EXISTS website_settings_store_key_uniq
    ON public.website_settings (store_id, setting_key);

-- products: was UNIQUE(LOWER(sku)) partial + UNIQUE(sku) partial; slug new
CREATE UNIQUE INDEX IF NOT EXISTS products_store_sku_lower_uniq
    ON public.products (store_id, LOWER(sku)) WHERE sku IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS products_store_sku_uniq
    ON public.products (store_id, sku) WHERE sku IS NOT NULL AND sku <> '';
CREATE UNIQUE INDEX IF NOT EXISTS products_store_slug_uniq
    ON public.products (store_id, slug) WHERE slug IS NOT NULL;

-- users: was UNIQUE(username), UNIQUE(email), UNIQUE(LOWER(email)) partial,
-- UNIQUE(phone_normalized) partial for customers (migration 006)
CREATE UNIQUE INDEX IF NOT EXISTS users_store_username_uniq
    ON public.users (store_id, username) WHERE username IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS users_store_email_uniq
    ON public.users (store_id, email) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS users_store_email_lower_uniq
    ON public.users (store_id, LOWER(email)) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS users_store_phone_uniq
    ON public.users (store_id, phone_normalized)
    WHERE role = 'customer' AND phone_normalized IS NOT NULL;

-- brands / categories: was UNIQUE(name)
CREATE UNIQUE INDEX IF NOT EXISTS brands_store_name_uniq
    ON public.brands (store_id, name);
CREATE UNIQUE INDEX IF NOT EXISTS categories_store_name_uniq
    ON public.categories (store_id, name);

-- orders / returns: was UNIQUE(order_number) / UNIQUE(return_number)
CREATE UNIQUE INDEX IF NOT EXISTS orders_store_order_number_uniq
    ON public.orders (store_id, order_number);
CREATE UNIQUE INDEX IF NOT EXISTS returns_store_return_number_uniq
    ON public.returns (store_id, return_number);

-- seo_settings: was UNIQUE(route_path)
CREATE UNIQUE INDEX IF NOT EXISTS seo_settings_store_route_uniq
    ON public.seo_settings (store_id, route_path);

-- addresses: scope the one-default / one-per-type partial uniques by store
CREATE UNIQUE INDEX IF NOT EXISTS addresses_store_one_default
    ON public.addresses (store_id, user_id) WHERE is_default;
CREATE UNIQUE INDEX IF NOT EXISTS addresses_store_one_admin_type
    ON public.addresses (store_id, user_id, address_type) WHERE address_type IS NOT NULL;

-- cart / wishlist: was UNIQUE(user_id, product_id, size) / PK(user_id, product_id)
CREATE UNIQUE INDEX IF NOT EXISTS customer_cart_items_store_uniq
    ON public.customer_cart_items (store_id, user_id, product_id, size);
CREATE UNIQUE INDEX IF NOT EXISTS customer_wishlist_store_uniq
    ON public.customer_wishlist (store_id, user_id, product_id);

-- Rollback: DROP INDEX IF EXISTS public.<name> for each index above (the
-- old global uniques are untouched, so rollback is safe at any time).
-- Full rollback SQL in docs/MIGRATION_RUNBOOK_P0.md.
