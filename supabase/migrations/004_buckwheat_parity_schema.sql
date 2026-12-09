-- FireFleet Buckwheat-Parity & Android Sync Evolution — v4
--
-- Additive, idempotent, fail-closed migration extending budgets, transactions,
-- and categories for:
--   1. Budget lifecycle (active/completed/archived, early finish, distribution strategy, rest carryover)
--   2. Refunds & offline-outbox idempotency (entry_type, client_tx_id)
--   3. Smart tag sorting & custom categories (usage_count, last_used_at, slug, archived)
--
-- Preserves all existing RLS, privilege closures, and data rows without
-- destructive table/row operations.

DO $$
DECLARE
  t TEXT;
  c RECORD;
BEGIN
  IF to_regnamespace('public') IS NULL THEN
    RAISE EXCEPTION 'Required schema public is missing; migration 004 stopped';
  END IF;

  FOREACH t IN ARRAY ARRAY['budgets', 'categories', 'transactions'] LOOP
    IF to_regclass(format('public.%I', t)) IS NULL THEN
      RAISE EXCEPTION 'Required table public.% is missing; migration 004 stopped', t;
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM pg_class cls
      JOIN pg_namespace ns ON ns.oid = cls.relnamespace
      WHERE ns.nspname = 'public'
        AND cls.relname = t
        AND cls.relrowsecurity
    ) THEN
      RAISE EXCEPTION 'RLS must remain enabled on public.%; migration 004 stopped', t;
    END IF;
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM pg_proc
    WHERE oid = 'public.update_updated_at_column()'::regprocedure
  ) THEN
    RAISE EXCEPTION 'public.update_updated_at_column() is missing; migration 004 stopped';
  END IF;

  -- Replace prior currency check cleanly if an older narrow check exists
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.budgets'::regclass
      AND contype = 'c'
      AND (
        conname = 'budgets_currency_check'
        OR pg_get_constraintdef(oid) ILIKE '%currency%INR%USD%'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.budgets DROP CONSTRAINT IF EXISTS %I', c.conname);
  END LOOP;
END $$;

-- ─── Budgets: lifecycle, distribution strategy, rest carry-over ──────────────
ALTER TABLE public.budgets
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS finished_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS distribution_strategy TEXT NOT NULL DEFAULT 'even',
  ADD COLUMN IF NOT EXISTS carryover_cents BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS auto_add_rest BOOLEAN NOT NULL DEFAULT TRUE;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'budgets_currency_check' AND conrelid = 'public.budgets'::regclass) THEN
    ALTER TABLE public.budgets
      ADD CONSTRAINT budgets_currency_check
      CHECK (currency IN ('INR','USD','EUR','GBP','JPY','AUD','CAD','CHF','SGD','AED')) NOT VALID;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'budgets_status_check' AND conrelid = 'public.budgets'::regclass) THEN
    ALTER TABLE public.budgets
      ADD CONSTRAINT budgets_status_check
      CHECK (status IN ('active', 'completed', 'archived')) NOT VALID;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'budgets_distribution_strategy_check' AND conrelid = 'public.budgets'::regclass) THEN
    ALTER TABLE public.budgets
      ADD CONSTRAINT budgets_distribution_strategy_check
      CHECK (distribution_strategy IN ('even', 'carry_next_day')) NOT VALID;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'budgets_carryover_range_check' AND conrelid = 'public.budgets'::regclass) THEN
    ALTER TABLE public.budgets
      ADD CONSTRAINT budgets_carryover_range_check
      CHECK (carryover_cents >= -999999900 AND carryover_cents <= 999999900) NOT VALID;
  END IF;
END $$;

-- ─── Transactions: refund/credit entries + offline outbox idempotency ────────
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS entry_type TEXT NOT NULL DEFAULT 'expense',
  ADD COLUMN IF NOT EXISTS client_tx_id TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'transactions_entry_type_check' AND conrelid = 'public.transactions'::regclass) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT transactions_entry_type_check
      CHECK (entry_type IN ('expense', 'refund')) NOT VALID;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'transactions_client_tx_id_len_check' AND conrelid = 'public.transactions'::regclass) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT transactions_client_tx_id_len_check
      CHECK (client_tx_id IS NULL OR char_length(client_tx_id) BETWEEN 8 AND 128) NOT VALID;
  END IF;
END $$;

-- ─── Categories: smart tag sorting & sync metadata ───────────────────────────
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS slug TEXT,
  ADD COLUMN IF NOT EXISTS usage_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_used_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'categories_slug_len_check' AND conrelid = 'public.categories'::regclass) THEN
    ALTER TABLE public.categories
      ADD CONSTRAINT categories_slug_len_check
      CHECK (slug IS NULL OR char_length(slug) <= 50) NOT VALID;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'categories_usage_count_check' AND conrelid = 'public.categories'::regclass) THEN
    ALTER TABLE public.categories
      ADD CONSTRAINT categories_usage_count_check
      CHECK (usage_count >= 0) NOT VALID;
  END IF;
END $$;

-- ─── Validate constraints explicitly ─────────────────────────────────────────
DO $$
DECLARE
  cname TEXT;
BEGIN
  FOREACH cname IN ARRAY ARRAY[
    'budgets_currency_check',
    'budgets_status_check',
    'budgets_distribution_strategy_check',
    'budgets_carryover_range_check',
    'transactions_entry_type_check',
    'transactions_client_tx_id_len_check',
    'categories_slug_len_check',
    'categories_usage_count_check'
  ] LOOP
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = cname AND NOT convalidated) THEN
      IF cname LIKE 'budgets_%' THEN
        EXECUTE format('ALTER TABLE public.budgets VALIDATE CONSTRAINT %I', cname);
      ELSIF cname LIKE 'transactions_%' THEN
        EXECUTE format('ALTER TABLE public.transactions VALIDATE CONSTRAINT %I', cname);
      ELSE
        EXECUTE format('ALTER TABLE public.categories VALIDATE CONSTRAINT %I', cname);
      END IF;
    END IF;
  END LOOP;
END $$;

-- ─── Triggers & Performance Indexes ──────────────────────────────────────────
DROP TRIGGER IF EXISTS update_categories_updated_at ON public.categories;
CREATE TRIGGER update_categories_updated_at
  BEFORE UPDATE ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX IF NOT EXISTS idx_budgets_user_status_end
  ON public.budgets(user_id, status, end_date DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_user_client_tx
  ON public.transactions(user_id, client_tx_id)
  WHERE client_tx_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_user_slug
  ON public.categories(user_id, slug)
  WHERE slug IS NOT NULL;

-- ─── Verify RLS ownership policies remain strict TO authenticated ────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'categories'
      AND policyname = 'Users can update own categories'
  ) THEN
    CREATE POLICY "Users can update own categories"
      ON public.categories FOR UPDATE TO authenticated
      USING ((SELECT auth.uid()) = user_id)
      WITH CHECK ((SELECT auth.uid()) = user_id);
  END IF;
END $$;
