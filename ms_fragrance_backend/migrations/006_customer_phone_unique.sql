-- 006_customer_phone_unique.sql
--
-- Goal: one customer per normalised phone number, enforced by PostgreSQL.
-- Phone values stay stored exactly as `users.phone` holds them; the generated
-- `phone_normalized` column (last 10 digits) is only used for comparison and
-- uniqueness. No customer row, name, order or address is deleted or merged.
--
-- STEP 1 — read-only duplicate pre-check (run this first, it changes nothing).
-- Only ids and the normalised phone are returned; names are deliberately not
-- selected. Every group with duplicate_count > 1 must be cleaned manually
-- before STEP 2 can succeed.
--
--   SELECT RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10) AS normalized_phone,
--          array_agg(id ORDER BY id) AS customer_ids,
--          COUNT(*)::int AS duplicate_count
--   FROM public.users
--   WHERE role = 'customer'
--     AND RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10) <> ''
--   GROUP BY 1
--   HAVING COUNT(*) > 1
--   ORDER BY 1;
--
-- Manual cleanup (do not run blindly; decide per group which customer to keep):
--   * re-point that customer's orders with
--       UPDATE public.orders SET user_id = <keep_id> WHERE user_id = <duplicate_id>;
--   * move/merge addresses, notes and status as needed;
--   * give the discarded row a distinct non-empty value, e.g.
--       UPDATE public.users SET phone = phone || '-DUP' WHERE id = <duplicate_id>;
--   * re-run STEP 1 until it returns no rows.
--
-- STEP 2 — dry run inside a transaction and roll back:
--   BEGIN;
--   \i migrations/006_customer_phone_unique.sql
--   ROLLBACK;
--
-- STEP 3 — real run after a pg_dump backup, then verify with the read-only
-- query in docs/ISSUE4_BACKEND_PLAN.md.
--
-- This file intentionally contains no BEGIN/COMMIT so it can be wrapped by the
-- operator. The guard below aborts the whole transaction if duplicates remain.

DO $$
DECLARE
    duplicate_groups integer;
BEGIN
    SELECT COUNT(*) INTO duplicate_groups
    FROM (
        SELECT RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10) AS normalized_phone
        FROM public.users
        WHERE role = 'customer'
          AND RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10) <> ''
        GROUP BY 1
        HAVING COUNT(*) > 1
    ) duplicates;

    IF duplicate_groups > 0 THEN
        RAISE EXCEPTION
            'Cannot add users_phone_normalized_uniq: % duplicate normalised-phone group(s) remain. Run the read-only query at the top of this file, clean them manually, then re-run.',
            duplicate_groups;
    END IF;
END
$$;

ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS phone_normalized TEXT
    GENERATED ALWAYS AS (
        NULLIF(RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10), '')
    ) STORED;

CREATE UNIQUE INDEX IF NOT EXISTS users_phone_normalized_uniq
    ON public.users (phone_normalized)
    WHERE role = 'customer' AND phone_normalized IS NOT NULL;
