# P0 migration runbook — 011 / 012 / 012b (operator-run, never app-run)
Order mandatory: **backup → 011 → 012 → deploy P0-11 code → smoke → (later window) 012b**. Never 012b with 012. From `ms_fragrance_backend/`; `MT3_TEST_DATABASE_URL`=disposable TEST db (001–010 applied), `DATABASE_URL`=live. No secrets here.
## 0. Backup (gate): `pg_dump "$env:DATABASE_URL" -Fc -f backup_pre011.dump` + Supabase branch/snapshot; test-restore both.
## 1. Prechecks (read-only, live): slug/SKU duplicates must be 0 groups before 012 slug index; NULL store_id counts per 011 (expect 0 after its backfill):
```sql
SELECT sku,slug,COUNT(*) FROM products WHERE sku IS NOT NULL AND slug IS NOT NULL GROUP BY 1,2 HAVING COUNT(*)>1;
SELECT COUNT(*) FROM users WHERE store_id IS NULL;
```
## 2. Dry-runs on TEST db (rolled back, nothing persists; 012b only after 011+012 applied there):
```powershell
psql "$env:MT3_TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -c "BEGIN;" -f migrations/011_store_id_not_null.sql -c "ROLLBACK;"
psql "$env:MT3_TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -c "BEGIN;" -f migrations/012_per_store_uniques.sql -c "ROLLBACK;"
psql "$env:MT3_TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -c "BEGIN;" -f migrations/012b_drop_global_uniques.sql -c "ROLLBACK;"
```
## 3. Real run (live, low-traffic, verify between files):
```powershell
psql "$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/011_store_id_not_null.sql
psql "$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/012_per_store_uniques.sql
# deploy P0-11 code commit (composite ON CONFLICT) + smoke: login, checkout test-mode, footer/SEO save, order+return create
# LATER window (fresh backup first): psql "$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/012b_drop_global_uniques.sql
```
## 4. Verification (all must pass):
```sql
SELECT COUNT(*) FROM products WHERE store_id IS NULL; -- repeat per 011 table; expect 0 everywhere (011 guard already enforces)
SELECT indexname FROM pg_indexes WHERE schemaname='public' AND indexname LIKE '%store%uniq%' ORDER BY 1; -- expect every 012 name
SELECT is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='products' AND column_name='store_id'; -- expect NO
```
Duplicate-key probe (rolled back, writes nothing):
```sql
BEGIN;
DO $$ BEGIN INSERT INTO public.brands (name, store_id) SELECT name, store_id FROM public.brands LIMIT 1;
RAISE EXCEPTION 'FAIL: duplicate accepted'; EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'PASS: duplicate rejected'; END $$;
ROLLBACK;
```
Cross-store coexistence (same SKU/slug/email store 1+9) is proven by `tests/integration/tenant/cross-store-uniques.test.js` on the test DB.
## 5. Rollback per file
- **011**: `ALTER TABLE public.<t> ALTER COLUMN store_id DROP NOT NULL;` ×15 (FKs may stay), or restore backup.
- **012**: `DROP INDEX IF EXISTS public.<name>;` per `*_store_*` index (globals untouched — always safe).
- **012b**: uncomment matching `-- ROLLBACK:` lines in `012b_drop_global_uniques.sql`; after 012b the P0-11 code commit is required.
