-- Ensure generic product columns exist (idempotent). Fixes product list/admin 500 when 002_generic_products.sql was not applied.
ALTER TABLE public.products
    ADD COLUMN IF NOT EXISTS sku TEXT,
    ADD COLUMN IF NOT EXISTS sale_price NUMERIC(12, 2),
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active',
    ADD COLUMN IF NOT EXISTS weight NUMERIC(12, 3),
    ADD COLUMN IF NOT EXISTS dimensions JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS seo JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS tags JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS options JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS variants JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS products_sku_unique_idx
    ON public.products (sku) WHERE sku IS NOT NULL AND sku <> '';
CREATE INDEX IF NOT EXISTS products_status_idx ON public.products (status);

ALTER TABLE public.order_items
    ALTER COLUMN size TYPE TEXT,
    ADD COLUMN IF NOT EXISTS variant_id TEXT,
    ADD COLUMN IF NOT EXISTS variant_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.return_items
    ALTER COLUMN size TYPE TEXT,
    ADD COLUMN IF NOT EXISTS variant_id TEXT,
    ADD COLUMN IF NOT EXISTS variant_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb;
