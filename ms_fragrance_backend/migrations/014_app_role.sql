-- 014_app_role.sql
-- MT3-12 / P0-12a (docs/MULTITENANT_P0_PLAN.md): dedicated app role so the
-- 013 RLS policies actually bind. The current app role on Supabase has
-- rolbypassrls=true, which makes ENABLE RLS inert for it.
--
-- Run as the owner (postgres) over a DIRECT connection (port 5432) or the
-- SQL editor, local test DB first. Idempotent: skips CREATE if msf_app
-- already exists. The password below is a PLACEHOLDER — immediately after
-- the real run, set the real one and put it only in the deploy secret store
-- (DATABASE_APP_URL), never in git:
--   ALTER ROLE msf_app PASSWORD '<real-secret-set-in-supabase-ui-or-psql>';
-- (Supabase: Database > Roles, or psql variable; then verify the pooler
-- form msf_app.[PROJECT-REF] on :6543 per the P0-12a notes.)
-- DATABASE_URL (owner) stays for scripts/migrations (create-admin etc.);
-- DATABASE_APP_URL is the msf_app :6543 URL the app uses only when
-- TENANT_MODE=on.
--
-- Pre-existing policies check (run before applying 013/014, record output):
--   SELECT tablename, policyname, roles, cmd FROM pg_policies
--    WHERE schemaname = 'public'
--      AND tablename IN ('products','users','website_settings','brands',
--        'categories','addresses','orders','order_items','customer_cart_items',
--        'customer_wishlist','returns','return_items','return_status_history',
--        'return_refunds','seo_settings')
--    ORDER BY tablename, policyname;
-- Note whether any policy other than tenant_isolation (013) exists on the
-- 15 tenant tables; unexpected policies may widen/narrow 013's fail-closed
-- rules (Postgres ORs permissive policies) and must be reviewed first.
-- Note: on dumps inheriting RLS, stores/store_domains may already have
-- relrowsecurity=true with NO policy — msf_app would then see 0 rows; the
-- msf_app_read policies below fix that (SELECT-only, no write policy).
--
-- Rollback: DROP POLICY IF EXISTS msf_app_read ON public.stores;
--   DROP POLICY IF EXISTS msf_app_read ON public.store_domains;
--   REVOKE ALL ON ALL TABLES/SEQUENCES IN SCHEMA public FROM msf_app;
--   REVOKE USAGE ON SCHEMA public FROM msf_app; DROP ROLE msf_app; (after
--   revoking function EXECUTE) — or simply point DATABASE_APP_URL back at
--   the owner URL and set TENANT_MODE=off; the role is then harmless.

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'msf_app') THEN
        CREATE ROLE msf_app LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD 'CHANGE_ME_IN_SUPABASE_UI';
    END IF;
END $$;

GRANT USAGE ON SCHEMA public TO msf_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.products, public.users, public.website_settings,
    public.brands, public.categories, public.addresses, public.orders, public.order_items,
    public.customer_cart_items, public.customer_wishlist, public.returns, public.return_items,
    public.return_status_history, public.return_refunds, public.seo_settings TO msf_app;
-- Tenant resolution reads the tenant registry (read-only for msf_app).
GRANT SELECT ON public.stores, public.store_domains TO msf_app;

-- stores/store_domains must stay readable by msf_app even when the dump
-- arrives with RLS already enabled and no policy (then msf_app sees 0
-- rows). Keep RLS enabled and grant a SELECT-only permissive policy; no
-- write policy exists, so msf_app cannot INSERT/UPDATE/DELETE them.
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_domains ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS msf_app_read ON public.stores;
CREATE POLICY msf_app_read ON public.stores FOR SELECT TO msf_app USING (true);
DROP POLICY IF EXISTS msf_app_read ON public.store_domains;
CREATE POLICY msf_app_read ON public.store_domains FOR SELECT TO msf_app USING (true);

GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO msf_app;
GRANT EXECUTE ON FUNCTION public.resolve_store_for_razorpay_order(text) TO msf_app;

-- Verification (expect rolsuper=f, rolbypassrls=f, rolcanlogin=t):
--   SELECT rolname, rolsuper, rolbypassrls, rolcanlogin FROM pg_roles WHERE rolname = 'msf_app';
