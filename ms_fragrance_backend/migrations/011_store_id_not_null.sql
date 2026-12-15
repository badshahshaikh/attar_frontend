-- 011_store_id_not_null.sql
-- P0-11 phase A (docs/MULTITENANT_P0_PLAN.md): make store_id mandatory.
--
-- Purpose: re-run the store-1 backfill (idempotent), refuse to proceed if any
-- row still has NULL store_id, then SET NOT NULL on all 15 tenant tables
-- (store_domains is already NOT NULL since 010) and add FKs to stores(id)
-- where still missing (010 added them inline; the DO block only fills gaps).
--
-- Prerequisites: migration 010 applied; P0-04..P0-10 code deployed (every
-- INSERT path stamps store_id — check NULL counts in MIGRATION_RUNBOOK_P0.md
-- first; rows created by un-retrofitted scripts/admin tools would be caught
-- by the guard). Backup verified before any real run. Dry-run commands and
-- rollback SQL: docs/MIGRATION_RUNBOOK_P0.md.
-- Idempotent; safe to re-run. No transaction wrapper and no CONCURRENTLY in
-- this file so the operator controls the transaction (BEGIN..ROLLBACK dry-run).

-- 1) Backfill (idempotent): every pre-existing row belongs to store 1.
UPDATE public.products SET store_id = (SELECT id FROM stores WHERE slug = 'ms-fragrance') WHERE store_id IS NULL;
UPDATE public.users SET store_id = (SELECT id FROM stores WHERE slug = 'ms-fragrance') WHERE store_id IS NULL;
UPDATE public.website_settings SET store_id = (SELECT id FROM stores WHERE slug = 'ms-fragrance') WHERE store_id IS NULL;
UPDATE public.brands SET store_id = (SELECT id FROM stores WHERE slug = 'ms-fragrance') WHERE store_id IS NULL;
UPDATE public.categories SET store_id = (SELECT id FROM stores WHERE slug = 'ms-fragrance') WHERE store_id IS NULL;
UPDATE public.addresses SET store_id = (SELECT id FROM stores WHERE slug = 'ms-fragrance') WHERE store_id IS NULL;
UPDATE public.orders SET store_id = (SELECT id FROM stores WHERE slug = 'ms-fragrance') WHERE store_id IS NULL;
UPDATE public.order_items SET store_id = (SELECT id FROM stores WHERE slug = 'ms-fragrance') WHERE store_id IS NULL;
UPDATE public.customer_cart_items SET store_id = (SELECT id FROM stores WHERE slug = 'ms-fragrance') WHERE store_id IS NULL;
UPDATE public.customer_wishlist SET store_id = (SELECT id FROM stores WHERE slug = 'ms-fragrance') WHERE store_id IS NULL;
UPDATE public.returns SET store_id = (SELECT id FROM stores WHERE slug = 'ms-fragrance') WHERE store_id IS NULL;
UPDATE public.return_items SET store_id = (SELECT id FROM stores WHERE slug = 'ms-fragrance') WHERE store_id IS NULL;
UPDATE public.return_status_history SET store_id = (SELECT id FROM stores WHERE slug = 'ms-fragrance') WHERE store_id IS NULL;
UPDATE public.return_refunds SET store_id = (SELECT id FROM stores WHERE slug = 'ms-fragrance') WHERE store_id IS NULL;
UPDATE public.seo_settings SET store_id = (SELECT id FROM stores WHERE slug = 'ms-fragrance') WHERE store_id IS NULL;

-- 2) Guard: abort the whole run if any NULL remains (e.g. a store row that
--    backfill cannot see, or inserts from an un-retrofitted writer).
DO $$
DECLARE
    t text;
    null_count bigint;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'products','users','website_settings','brands','categories','addresses',
        'orders','order_items','customer_cart_items','customer_wishlist',
        'returns','return_items','return_status_history','return_refunds','seo_settings'
    ] LOOP
        EXECUTE format('SELECT COUNT(*) FROM public.%I WHERE store_id IS NULL', t) INTO null_count;
        IF null_count > 0 THEN
            RAISE EXCEPTION '011 aborted: public.% still has % row(s) with NULL store_id', t, null_count;
        END IF;
    END LOOP;
END $$;

-- 3) FKs to stores(id) where missing (010 added them inline; gap-fill only).
DO $$
DECLARE
    t text;
    has_fk boolean;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'products','users','website_settings','brands','categories','addresses',
        'orders','order_items','customer_cart_items','customer_wishlist',
        'returns','return_items','return_status_history','return_refunds','seo_settings'
    ] LOOP
        SELECT EXISTS (
            SELECT 1
              FROM pg_constraint c
              JOIN pg_attribute a
                ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
             WHERE c.conrelid = ('public.' || t)::regclass
               AND c.contype = 'f'
               AND a.attname = 'store_id'
        ) INTO has_fk;
        IF NOT has_fk THEN
            EXECUTE format(
                'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (store_id) REFERENCES public.stores(id)',
                t, t || '_store_id_fkey'
            );
        END IF;
    END LOOP;
END $$;

-- 4) NOT NULL.
ALTER TABLE public.products ALTER COLUMN store_id SET NOT NULL;
ALTER TABLE public.users ALTER COLUMN store_id SET NOT NULL;
ALTER TABLE public.website_settings ALTER COLUMN store_id SET NOT NULL;
ALTER TABLE public.brands ALTER COLUMN store_id SET NOT NULL;
ALTER TABLE public.categories ALTER COLUMN store_id SET NOT NULL;
ALTER TABLE public.addresses ALTER COLUMN store_id SET NOT NULL;
ALTER TABLE public.orders ALTER COLUMN store_id SET NOT NULL;
ALTER TABLE public.order_items ALTER COLUMN store_id SET NOT NULL;
ALTER TABLE public.customer_cart_items ALTER COLUMN store_id SET NOT NULL;
ALTER TABLE public.customer_wishlist ALTER COLUMN store_id SET NOT NULL;
ALTER TABLE public.returns ALTER COLUMN store_id SET NOT NULL;
ALTER TABLE public.return_items ALTER COLUMN store_id SET NOT NULL;
ALTER TABLE public.return_status_history ALTER COLUMN store_id SET NOT NULL;
ALTER TABLE public.return_refunds ALTER COLUMN store_id SET NOT NULL;
ALTER TABLE public.seo_settings ALTER COLUMN store_id SET NOT NULL;

-- Rollback: ALTER TABLE public.<t> ALTER COLUMN store_id DROP NOT NULL for
-- each table above (FKs may stay — harmless). Full per-file rollback SQL in
-- docs/MIGRATION_RUNBOOK_P0.md.
