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
-- Rollback: REVOKE ALL ON ALL TABLES/SEQUENCES IN SCHEMA public FROM msf_app;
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
-- Tenant resolution reads the tenant registry (not RLS-protected, read-only).
GRANT SELECT ON public.stores, public.store_domains TO msf_app;

GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO msf_app;
GRANT EXECUTE ON FUNCTION public.resolve_store_for_razorpay_order(text) TO msf_app;

-- Verification (expect rolsuper=f, rolbypassrls=f, rolcanlogin=t):
--   SELECT rolname, rolsuper, rolbypassrls, rolcanlogin FROM pg_roles WHERE rolname = 'msf_app';
