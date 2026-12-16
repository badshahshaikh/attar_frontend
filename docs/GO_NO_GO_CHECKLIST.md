# GO / NO-GO checklist — TENANT_MODE=on (MT3-12, P0-12/12a)

## Before the flip (all must pass)
- [ ] Backup taken AND restore proven on staging; migrations 010–014 applied in order, dry-run first.
- [ ] 0 rows with NULL store_id across the 15 tenant tables; 011 NOT NULL + 012 per-store uniques green.
- [ ] `rls-app-role.test.js` green on the test DB (msf_app: own-store only, unset = 0 rows, wrong-store insert 42501).
- [ ] `pg_roles`: msf_app rolsuper=f, rolbypassrls=f, rolcanlogin=t; `SELECT current_user` via DATABASE_APP_URL pooler string = msf_app.
- [ ] DATABASE_APP_URL set (msf_app, :6543), DB_POOL_MAX=2; DATABASE_URL (owner) retained for scripts/migrations.
- [ ] Full backend suite at/above baseline; leak harness green; no `[PG_POOL_ERROR]`.
- [ ] Real msf_app password set in secret store (placeholder CHANGE_ME_IN_SUPABASE_UI replaced); never in git/logs.
- [ ] Rollback rehearsed once on staging; low-traffic window chosen; watchers assigned for 1 h.

## Flip
- [ ] Set TENANT_MODE=on in deploy env only (code default stays off). Redeploy. Admins/customers re-login once.

## Smoke list (every request sends Origin: https://msfragrance.in)
- [ ] Assert `Access-Control-Allow-Origin: https://msfragrance.in` on EVERY response below; any mismatch = NO-GO.
- [ ] GET /api/health, /api/health/db (200, connected).
- [ ] GET /api/products, /api/catalog/brands, /api/catalog/categories (store 1 data).
- [ ] GET /api/settings/footer, /api/seo/public/sitemap.
- [ ] Admin login + GET /api/analytics/summary (numbers unchanged); customer login + GET /api/customer/orders.
- [ ] Razorpay test-mode webhook on a test order (marks paid once; duplicate delivery is a no-op).
- [ ] Invoice PDF for a seeded order; no [DB_SLOW_QUERY]/[PG_POOL_ERROR] in logs for 1 h.

## Rollback (< 5 minutes, env-only)
1. Set TENANT_MODE=off, redeploy (or unset DATABASE_APP_URL). App returns to owner pool, byte-identical paths.
2. Re-run health + products + login smoke (with the Origin header + ACAO assert above).
3. Only if RLS itself blocks: run the rollback comments in 013/014 (DROP POLICY / DISABLE RLS / DROP ROLE).
Escalate to owner if smoke fails after rollback.
