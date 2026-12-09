-- =============================================================================
-- FireFleet — Test Data Reset Script
-- =============================================================================
--
-- SAFETY: This script is authorized ONLY for Supabase project: pcancrkntdvnlvgbuitl
-- DO NOT execute this against any other project.
--
-- PURPOSE: Wipes all test user data from transactions, budgets, and categories
--          inside a guarded PL/pgSQL block that fails closed unless explicit
--          session confirmation is provided.
--
-- EXECUTION: Run in the Supabase SQL Editor inside a single transaction:
--   BEGIN;
--   SET LOCAL firefleet.confirm_test_reset = 'pcancrkntdvnlvgbuitl';
--   -- then run this script
--   COMMIT;
--
-- =============================================================================

-- Step 1: Pre-wipe row counts (verify expected state before deletion)
SELECT 'transactions' AS table_name, COUNT(*) AS row_count FROM public.transactions
UNION ALL
SELECT 'budgets', COUNT(*) FROM public.budgets
UNION ALL
SELECT 'categories', COUNT(*) FROM public.categories;

-- Step 2: Guarded wipe — fails closed unless explicit test marker is set
DO $$
DECLARE
  v_confirm text := COALESCE(current_setting('firefleet.confirm_test_reset', true), '');
  v_env     text := COALESCE(current_setting('app.environment', true), '');
  v_db      text := current_database();
BEGIN
  IF v_env IN ('production', 'prod') THEN
    RAISE EXCEPTION 'Refusing test_data_reset.sql on production environment (%)', v_env;
  END IF;

  IF v_confirm <> 'pcancrkntdvnlvgbuitl' THEN
    RAISE EXCEPTION 'Unguarded reset blocked for database "%". Set SET LOCAL firefleet.confirm_test_reset = ''pcancrkntdvnlvgbuitl'' to authorize.', v_db;
  END IF;

  -- Delete all test data in dependency order
  -- (transactions reference budgets, so delete transactions first)
  DELETE FROM public.transactions;
  DELETE FROM public.budgets;
  DELETE FROM public.categories;
END $$;

-- Step 3: Post-wipe verification — all counts must be 0
SELECT 'transactions' AS table_name, COUNT(*) AS row_count FROM public.transactions
UNION ALL
SELECT 'budgets', COUNT(*) FROM public.budgets
UNION ALL
SELECT 'categories', COUNT(*) FROM public.categories;

-- Step 4: Verify RLS policies are still active after the wipe
SELECT
  schemaname,
  tablename,
  rowsecurity AS rls_enabled
FROM
  pg_tables
WHERE
  schemaname = 'public'
  AND tablename IN ('transactions', 'budgets', 'categories')
ORDER BY tablename;

-- Step 5: Verify all expected indexes are present
SELECT
  indexname,
  tablename
FROM
  pg_indexes
WHERE
  schemaname = 'public'
  AND tablename IN ('transactions', 'budgets', 'categories')
ORDER BY tablename, indexname;

-- =============================================================================
-- End of test_data_reset.sql
-- Project: pcancrkntdvnlvgbuitl
-- =============================================================================
