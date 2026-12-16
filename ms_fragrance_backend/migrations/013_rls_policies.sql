-- 013_rls_policies.sql
-- MT3-12 / P0-12 (docs/MULTITENANT_P0_PLAN.md): fail-closed RLS backstop.
--
-- ENABLE ROW LEVEL SECURITY on the 15 tenant tables (unchanged by pre-MT3-12
-- code paths not yet migrated; stores/store_domains stay OUT of RLS so tenant
-- resolution can always read them). One policy per table: a row is visible /
-- writable only when the transaction-local app.store_id GUC equals its
-- store_id. Unset/empty GUC => NULLIF(...) IS NULL => store_id = NULL is
-- never true => ZERO rows (fail closed). No FORCE ROW LEVEL SECURITY: the
-- table owner (postgres) keeps bypassing, which is what makes the SECURITY
-- DEFINER resolver below work without weakening the policies for msf_app.
--
-- This binds ONLY for connections that are not BYPASSRLS/superuser: run as
-- the owner for migrations, and point the app at msf_app (014) +
-- DATABASE_APP_URL before relying on it. With the default owner URL and
-- TENANT_MODE off, behaviour is unchanged.
--
-- Dry-run (local test DB only, never production first):
--   psql "$env:MT3_TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -c "BEGIN;" -f migrations/013_rls_policies.sql -c "ROLLBACK;"
-- Rollback (per table): DROP POLICY IF EXISTS tenant_isolation ON public.<t>;
--   ALTER TABLE public.<t> DISABLE ROW LEVEL SECURITY;
-- and DROP FUNCTION IF EXISTS public.resolve_store_for_razorpay_order(text);

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_wishlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seo_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON public.products;
CREATE POLICY tenant_isolation ON public.products USING (store_id = NULLIF(current_setting('app.store_id', true), '')::int) WITH CHECK (store_id = NULLIF(current_setting('app.store_id', true), '')::int);
DROP POLICY IF EXISTS tenant_isolation ON public.users;
CREATE POLICY tenant_isolation ON public.users USING (store_id = NULLIF(current_setting('app.store_id', true), '')::int) WITH CHECK (store_id = NULLIF(current_setting('app.store_id', true), '')::int);
DROP POLICY IF EXISTS tenant_isolation ON public.website_settings;
CREATE POLICY tenant_isolation ON public.website_settings USING (store_id = NULLIF(current_setting('app.store_id', true), '')::int) WITH CHECK (store_id = NULLIF(current_setting('app.store_id', true), '')::int);
DROP POLICY IF EXISTS tenant_isolation ON public.brands;
CREATE POLICY tenant_isolation ON public.brands USING (store_id = NULLIF(current_setting('app.store_id', true), '')::int) WITH CHECK (store_id = NULLIF(current_setting('app.store_id', true), '')::int);
DROP POLICY IF EXISTS tenant_isolation ON public.categories;
CREATE POLICY tenant_isolation ON public.categories USING (store_id = NULLIF(current_setting('app.store_id', true), '')::int) WITH CHECK (store_id = NULLIF(current_setting('app.store_id', true), '')::int);
DROP POLICY IF EXISTS tenant_isolation ON public.addresses;
CREATE POLICY tenant_isolation ON public.addresses USING (store_id = NULLIF(current_setting('app.store_id', true), '')::int) WITH CHECK (store_id = NULLIF(current_setting('app.store_id', true), '')::int);
DROP POLICY IF EXISTS tenant_isolation ON public.orders;
CREATE POLICY tenant_isolation ON public.orders USING (store_id = NULLIF(current_setting('app.store_id', true), '')::int) WITH CHECK (store_id = NULLIF(current_setting('app.store_id', true), '')::int);
DROP POLICY IF EXISTS tenant_isolation ON public.order_items;
CREATE POLICY tenant_isolation ON public.order_items USING (store_id = NULLIF(current_setting('app.store_id', true), '')::int) WITH CHECK (store_id = NULLIF(current_setting('app.store_id', true), '')::int);
DROP POLICY IF EXISTS tenant_isolation ON public.customer_cart_items;
CREATE POLICY tenant_isolation ON public.customer_cart_items USING (store_id = NULLIF(current_setting('app.store_id', true), '')::int) WITH CHECK (store_id = NULLIF(current_setting('app.store_id', true), '')::int);
DROP POLICY IF EXISTS tenant_isolation ON public.customer_wishlist;
CREATE POLICY tenant_isolation ON public.customer_wishlist USING (store_id = NULLIF(current_setting('app.store_id', true), '')::int) WITH CHECK (store_id = NULLIF(current_setting('app.store_id', true), '')::int);
DROP POLICY IF EXISTS tenant_isolation ON public.returns;
CREATE POLICY tenant_isolation ON public.returns USING (store_id = NULLIF(current_setting('app.store_id', true), '')::int) WITH CHECK (store_id = NULLIF(current_setting('app.store_id', true), '')::int);
DROP POLICY IF EXISTS tenant_isolation ON public.return_items;
CREATE POLICY tenant_isolation ON public.return_items USING (store_id = NULLIF(current_setting('app.store_id', true), '')::int) WITH CHECK (store_id = NULLIF(current_setting('app.store_id', true), '')::int);
DROP POLICY IF EXISTS tenant_isolation ON public.return_status_history;
CREATE POLICY tenant_isolation ON public.return_status_history USING (store_id = NULLIF(current_setting('app.store_id', true), '')::int) WITH CHECK (store_id = NULLIF(current_setting('app.store_id', true), '')::int);
DROP POLICY IF EXISTS tenant_isolation ON public.return_refunds;
CREATE POLICY tenant_isolation ON public.return_refunds USING (store_id = NULLIF(current_setting('app.store_id', true), '')::int) WITH CHECK (store_id = NULLIF(current_setting('app.store_id', true), '')::int);
DROP POLICY IF EXISTS tenant_isolation ON public.seo_settings;
CREATE POLICY tenant_isolation ON public.seo_settings USING (store_id = NULLIF(current_setting('app.store_id', true), '')::int) WITH CHECK (store_id = NULLIF(current_setting('app.store_id', true), '')::int);

-- Webhook resolver: Razorpay sends no tenant context. SECURITY DEFINER runs
-- as the function owner (table owner, no FORCE above) so it can find the
-- order's store_id under fail-closed RLS; the caller then runs all order
-- reads/writes inside withTenant(that store). Fixed search_path prevents
-- object hijacking via a caller-set search_path.
CREATE OR REPLACE FUNCTION public.resolve_store_for_razorpay_order(p_razorpay_order_id text)
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT store_id FROM public.orders
     WHERE razorpay_order_id = p_razorpay_order_id
     LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.resolve_store_for_razorpay_order(text) FROM PUBLIC;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'msf_app') THEN
        GRANT EXECUTE ON FUNCTION public.resolve_store_for_razorpay_order(text) TO msf_app;
    END IF;
END $$;
