'use client';

import { useCallback, useEffect, useState } from 'react';
import { getSupabaseBrowserClient } from '@/lib/supabase';
import {
  useStore,
  type Budget,
  type Currency,
  type DistributionStrategy,
  type PeriodType,
} from '@/lib/store';
import { useAuth } from './useAuth';
import {
  computeFinishBudgetSummary,
  generateId,
  isValidCurrency,
  isValidIsoDate,
  toDateInputValue,
} from '@/lib/utils';
import { getBudgetCacheState, setCachedBudget } from '@/lib/cache';
import { readGuestVault, writeGuestVault } from '@/lib/localVault';
import { enqueueOfflineOp, flushUserOutbox } from '@/lib/syncQueue';
import {
  assertMutationAllowed,
  dedupeInFlight,
  markFetched,
  shouldRevalidate,
} from '@/lib/rateLimit';

const supabase = getSupabaseBrowserClient();

const VALID_PERIOD_TYPES: PeriodType[] = ['weekly', 'monthly', 'custom'];
const VALID_STRATEGIES: DistributionStrategy[] = ['even', 'carry_next_day'];
const REVALIDATE_COOLDOWN_MS = 2 * 60 * 1000;

interface CreateBudgetParams {
  amount: number;
  currency: Currency;
  periodType: PeriodType;
  startDate: string;
  endDate: string;
  distributionStrategy?: DistributionStrategy;
  carryOverCents?: number;
  autoAddRest?: boolean;
}

interface UpdateBudgetParams {
  amount?: number;
  endDate?: string;
  distributionStrategy?: DistributionStrategy;
  autoAddRest?: boolean;
}

function isMissingExtendedColumn(error: { message?: string } | null): boolean {
  const msg = error?.message?.toLowerCase() ?? '';
  return (
    msg.includes('column') &&
    (msg.includes('status') ||
      msg.includes('distribution_strategy') ||
      msg.includes('carryover_cents') ||
      msg.includes('auto_add_rest') ||
      msg.includes('finished_at'))
  );
}

export function useBudget() {
  const { user, isGuest } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const clearError = useCallback(() => setError(null), []);
  const setBudget = useStore((s) => s.setBudget);
  const setPastBudgets = useStore((s) => s.setPastBudgets);
  const setTransactions = useStore((s) => s.setTransactions);
  const budget = useStore((s) => s.budget);
  const pastBudgets = useStore((s) => s.pastBudgets);

  const normalizeBudgetRow = useCallback((data: Record<string, unknown>, ownerId: string): Budget | null => {
    const currency = isValidCurrency(data.currency) ? data.currency : 'INR';
    const periodType = VALID_PERIOD_TYPES.includes(data.period_type as PeriodType)
      ? (data.period_type as PeriodType)
      : 'monthly';
    const amount = Number(data.amount);
    if (!isFinite(amount) || amount <= 0) return null;

    const strategy = VALID_STRATEGIES.includes(data.distribution_strategy as DistributionStrategy)
      ? (data.distribution_strategy as DistributionStrategy)
      : 'even';

    return {
      id: String(data.id),
      amount: Math.round(amount * 100) / 100,
      currency,
      periodType,
      startDate: String(data.start_date),
      endDate: String(data.end_date),
      userId: ownerId,
      status:
        data.status === 'completed' || data.status === 'archived'
          ? data.status
          : 'active',
      finishedAt: data.finished_at ? String(data.finished_at) : null,
      distributionStrategy: strategy,
      carryOverCents: Number.isFinite(Number(data.carryover_cents))
        ? Math.round(Number(data.carryover_cents))
        : 0,
      autoAddRest: typeof data.auto_add_rest === 'boolean' ? data.auto_add_rest : true,
    };
  }, []);

  const fetchPastBudgets = useCallback(async () => {
    if (isGuest) {
      const guest = await readGuestVault();
      setPastBudgets(guest.pastBudgets);
      return;
    }
    if (!user) return;
    const callerUserId = user.id;
    try {
      const res = await supabase
        .from('budgets')
        .select(
          'id, amount, currency, period_type, start_date, end_date, user_id, status, finished_at, distribution_strategy, carryover_cents, auto_add_rest'
        )
        .eq('user_id', callerUserId)
        .in('status', ['completed', 'archived'])
        .order('end_date', { ascending: false })
        .limit(24);

      if (res.error && isMissingExtendedColumn(res.error)) {
        const today = toDateInputValue();
        const fallback = await supabase
          .from('budgets')
          .select('id, amount, currency, period_type, start_date, end_date, user_id')
          .eq('user_id', callerUserId)
          .lt('end_date', today)
          .order('end_date', { ascending: false })
          .limit(24);
        if (useStore.getState().currentUser?.id !== callerUserId || fallback.error) return;
        const list = ((fallback.data ?? []) as Record<string, unknown>[])
          .map((row: Record<string, unknown>) => normalizeBudgetRow(row, callerUserId))
          .filter((b: Budget | null): b is Budget => Boolean(b));
        setPastBudgets(list);
        return;
      }

      if (useStore.getState().currentUser?.id !== callerUserId || res.error) return;
      const list = ((res.data ?? []) as Record<string, unknown>[])
        .map((row: Record<string, unknown>) => normalizeBudgetRow(row, callerUserId))
        .filter((b: Budget | null): b is Budget => Boolean(b));
      setPastBudgets(list);
    } catch {
      // non-fatal for secondary past cycles view
    }
  }, [isGuest, user, normalizeBudgetRow, setPastBudgets]);

  const fetchBudget = useCallback(
    async (force = false) => {
      if (isGuest) {
        const guest = await readGuestVault();
        setError(null);
        setBudget(guest.activeBudget);
        setPastBudgets(guest.pastBudgets);
        return;
      }

      if (!user) return;
      const callerUserId = user.id;
      const fetchKey = `budget:${callerUserId}`;

      if (!force && !shouldRevalidate(fetchKey, REVALIDATE_COOLDOWN_MS)) {
        return;
      }

      await dedupeInFlight(fetchKey, async () => {
        try {
          const today = toDateInputValue();
          let data: Record<string, unknown> | null = null;
          let dbError: { message?: string } | null = null;

          const extended = await supabase
            .from('budgets')
            .select(
              'id, amount, currency, period_type, start_date, end_date, user_id, status, finished_at, distribution_strategy, carryover_cents, auto_add_rest'
            )
            .eq('user_id', callerUserId)
            .eq('status', 'active')
            .gte('end_date', today)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          if (extended.error && isMissingExtendedColumn(extended.error)) {
            const legacy = await supabase
              .from('budgets')
              .select('id, amount, currency, period_type, start_date, end_date, user_id')
              .eq('user_id', callerUserId)
              .gte('end_date', today)
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle();
            data = legacy.data as Record<string, unknown> | null;
            dbError = legacy.error;
          } else {
            data = extended.data as Record<string, unknown> | null;
            dbError = extended.error;
          }

          if (useStore.getState().currentUser?.id !== callerUserId) return;

          if (dbError) {
            console.error('[useBudget] fetch error:', dbError.message);
            const cached = await getBudgetCacheState(callerUserId);
            if (cached.hit && cached.data) {
              setBudget(cached.data);
              setError(null);
              return;
            }
            setError('Could not load your budget. Check your connection and retry.');
            return;
          }

          if (data) {
            if (String(data.user_id) !== callerUserId) {
              console.error('[useBudget] Cross-user data in response; discarding');
              setError('Session mismatch while loading budget. Please retry.');
              return;
            }

            const validated = normalizeBudgetRow(data, callerUserId);
            if (!validated) {
              setError('Received invalid budget data from server.');
              return;
            }

            setError(null);
            setBudget(validated);
            markFetched(fetchKey);
            void setCachedBudget(callerUserId, validated);
          } else {
            setError(null);
            setBudget(null);
            setTransactions([]);
            markFetched(fetchKey);
            void setCachedBudget(callerUserId, null);
          }
        } catch (err) {
          if (useStore.getState().currentUser?.id !== callerUserId) return;
          console.error('[useBudget] unexpected fetch error:', err instanceof Error ? err.message : 'unknown');
          setError('Could not load your budget. Check your connection and retry.');
        }
      });
    },
    [isGuest, user, normalizeBudgetRow, setBudget, setPastBudgets, setTransactions]
  );

  // Hydrate from IndexedDB / Guest Vault on mount
  useEffect(() => {
    if (isGuest) {
      void (async () => {
        const guest = await readGuestVault();
        if (useStore.getState().currentUser) return;
        setBudget(guest.activeBudget);
        setPastBudgets(guest.pastBudgets);
      })();
      return;
    }

    if (!user) return;
    if (budget) return;

    let cancelled = false;

    async function hydrate() {
      if (!user) return;
      const hydrateUserId = user.id;
      const fetchKey = `budget:${hydrateUserId}`;

      const cached = await getBudgetCacheState(hydrateUserId);
      if (useStore.getState().currentUser?.id !== hydrateUserId || cancelled) return;

      if (cached.hit) {
        setBudget(cached.data);
        if (!cached.data) setTransactions([]);
        markFetched(fetchKey);
        return;
      }

      await fetchBudget(true);
    }

    void hydrate();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, isGuest]);

  // Revalidate on window focus and visibility restore — zero polling
  useEffect(() => {
    if (!user || isGuest) return;
    const uid = user.id;

    function maybeRevalidate() {
      void flushUserOutbox(uid);
      if (!shouldRevalidate(`budget:${uid}`, REVALIDATE_COOLDOWN_MS)) return;
      void fetchBudget();
    }

    function onVisibilityChange() {
      if (document.visibilityState === 'visible') maybeRevalidate();
    }

    function onFocus() {
      maybeRevalidate();
    }

    function onOnline() {
      void flushUserOutbox(uid);
      void fetchBudget(true);
    }

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
    };
  }, [user, isGuest, fetchBudget]);

  const createBudget = useCallback(
    async (params: CreateBudgetParams) => {
      if (!user && !isGuest) throw new Error('Not authenticated');
      if (!isFinite(params.amount) || params.amount <= 0 || params.amount > 9_999_999) {
        throw new Error('Invalid budget amount');
      }
      if (!isValidCurrency(params.currency)) throw new Error('Invalid currency');
      if (!VALID_PERIOD_TYPES.includes(params.periodType)) throw new Error('Invalid period');
      if (
        !isValidIsoDate(params.startDate) ||
        !isValidIsoDate(params.endDate) ||
        params.endDate < params.startDate
      ) {
        throw new Error('Invalid budget date range');
      }

      const safeAmount = Math.round(params.amount * 100) / 100;
      const strategy: DistributionStrategy = params.distributionStrategy ?? 'even';
      const carryOverCents = Math.round(params.carryOverCents ?? 0);
      const autoAddRest = params.autoAddRest ?? true;

      if (isGuest) {
        const guest = await readGuestVault();
        const created: Budget = {
          id: generateId(),
          amount: safeAmount,
          currency: params.currency,
          periodType: params.periodType,
          startDate: params.startDate,
          endDate: params.endDate,
          userId: 'guest-local',
          status: 'active',
          finishedAt: null,
          distributionStrategy: strategy,
          carryOverCents,
          autoAddRest,
        };
        const updatedPast = guest.activeBudget
          ? [
              { ...guest.activeBudget, status: 'completed' as const, finishedAt: new Date().toISOString() },
              ...guest.pastBudgets,
            ]
          : guest.pastBudgets;
        await writeGuestVault({
          ...guest,
          activeBudget: created,
          pastBudgets: updatedPast,
          transactions: [],
        });
        setBudget(created);
        setPastBudgets(updatedPast);
        setTransactions([]);
        return;
      }

      if (!user) throw new Error('Not authenticated');
      assertMutationAllowed(`budget-write:${user.id}`);
      const callerUserId = user.id;

      const extendedPayload = {
        user_id: callerUserId,
        amount: safeAmount,
        currency: params.currency,
        period_type: params.periodType,
        start_date: params.startDate,
        end_date: params.endDate,
        status: 'active',
        distribution_strategy: strategy,
        carryover_cents: carryOverCents,
        auto_add_rest: autoAddRest,
      };

      const res = await supabase
        .from('budgets')
        .insert(extendedPayload)
        .select(
          'id, amount, currency, period_type, start_date, end_date, user_id, status, finished_at, distribution_strategy, carryover_cents, auto_add_rest'
        )
        .single();

      let rowData: Record<string, unknown> | null = res.data as Record<string, unknown> | null;
      if (res.error) {
        if (isMissingExtendedColumn(res.error)) {
          const legacy = await supabase
            .from('budgets')
            .insert({
              user_id: callerUserId,
              amount: safeAmount,
              currency: params.currency,
              period_type: params.periodType,
              start_date: params.startDate,
              end_date: params.endDate,
            })
            .select('id, amount, currency, period_type, start_date, end_date, user_id')
            .single();
          if (legacy.error) throw legacy.error;
          rowData = legacy.data as Record<string, unknown>;
        } else if (typeof navigator !== 'undefined' && !navigator.onLine) {
          const offlineBudget: Budget = {
            id: generateId(),
            amount: safeAmount,
            currency: params.currency,
            periodType: params.periodType,
            startDate: params.startDate,
            endDate: params.endDate,
            userId: callerUserId,
            status: 'active',
            finishedAt: null,
            distributionStrategy: strategy,
            carryOverCents,
            autoAddRest,
          };
          await enqueueOfflineOp({
            id: generateId(),
            userId: callerUserId,
            kind: 'upsert_budget',
            budget: offlineBudget,
            queuedAt: Date.now(),
          });
          setBudget(offlineBudget);
          setTransactions([]);
          void setCachedBudget(callerUserId, offlineBudget);
          return;
        } else {
          throw res.error;
        }
      }

      if (useStore.getState().currentUser?.id !== callerUserId || !rowData) return;

      const validated = normalizeBudgetRow(rowData, callerUserId);
      if (!validated) throw new Error('Invalid budget returned by server');

      setBudget(validated);
      setTransactions([]);
      markFetched(`budget:${callerUserId}`);
      void setCachedBudget(callerUserId, validated);
    },
    [user, isGuest, normalizeBudgetRow, setBudget, setPastBudgets, setTransactions]
  );

  /**
   * Mid-period edit (Buckwheat-style): adjusts budget amount, end date,
   * redistribution mode, or auto-add-rest WITHOUT wiping existing expenses.
   */
  const updateBudget = useCallback(
    async (updates: UpdateBudgetParams): Promise<Budget> => {
      if (!budget) throw new Error('No active budget');
      if (!user && !isGuest) throw new Error('Not authenticated');

      if (updates.amount !== undefined) {
        if (!isFinite(updates.amount) || updates.amount <= 0 || updates.amount > 9_999_999) {
          throw new Error('Invalid amount');
        }
      }
      if (updates.endDate !== undefined) {
        if (!isValidIsoDate(updates.endDate) || updates.endDate < budget.startDate) {
          throw new Error('End date must be on or after start date');
        }
      }

      const nextBudget: Budget = {
        ...budget,
        amount:
          updates.amount !== undefined
            ? Math.round(updates.amount * 100) / 100
            : budget.amount,
        endDate: updates.endDate ?? budget.endDate,
        distributionStrategy:
          updates.distributionStrategy ?? budget.distributionStrategy ?? 'even',
        autoAddRest: updates.autoAddRest ?? budget.autoAddRest ?? true,
      };

      if (isGuest) {
        const guest = await readGuestVault();
        await writeGuestVault({ ...guest, activeBudget: nextBudget });
        setBudget(nextBudget);
        return nextBudget;
      }

      if (!user || budget.userId !== user.id) throw new Error('Budget ownership mismatch');
      assertMutationAllowed(`budget-write:${user.id}`);
      const callerUserId = user.id;

      // Optimistic local state + cache update
      setBudget(nextBudget);
      void setCachedBudget(callerUserId, nextBudget);

      const { error: dbErr } = await supabase
        .from('budgets')
        .update({
          amount: nextBudget.amount,
          end_date: nextBudget.endDate,
          distribution_strategy: nextBudget.distributionStrategy,
          auto_add_rest: nextBudget.autoAddRest,
        })
        .eq('id', budget.id)
        .eq('user_id', callerUserId);

      if (dbErr) {
        if (isMissingExtendedColumn(dbErr)) {
          const fallback = await supabase
            .from('budgets')
            .update({
              amount: nextBudget.amount,
              end_date: nextBudget.endDate,
            })
            .eq('id', budget.id)
            .eq('user_id', callerUserId);
          if (fallback.error) throw fallback.error;
        } else if (typeof navigator !== 'undefined' && !navigator.onLine) {
          await enqueueOfflineOp({
            id: generateId(),
            userId: callerUserId,
            kind: 'upsert_budget',
            budget: nextBudget,
            queuedAt: Date.now(),
          });
        } else {
          // Roll back optimistic state on explicit server rejection
          setBudget(budget);
          void setCachedBudget(callerUserId, budget);
          throw dbErr;
        }
      }

      markFetched(`budget:${callerUserId}`);
      return nextBudget;
    },
    [budget, user, isGuest, setBudget]
  );

  const updateBudgetAmount = useCallback(
    async (newAmount: number): Promise<number> => {
      const updated = await updateBudget({ amount: newAmount });
      return updated.amount;
    },
    [updateBudget]
  );

  /**
   * Finish active cycle early (Buckwheat style), archive it, and return leftover restCents.
   */
  const finishBudgetEarly = useCallback(
    async ({ carryOverRest }: { carryOverRest: boolean }) => {
      if (!budget) throw new Error('No active budget');
      const currentTxs = useStore.getState().transactions;
      const summary = computeFinishBudgetSummary(budget, currentTxs);
      const finishedBudget: Budget = {
        ...budget,
        status: 'completed',
        finishedAt: new Date().toISOString(),
      };

      if (isGuest) {
        const guest = await readGuestVault();
        const nextPast = [finishedBudget, ...guest.pastBudgets];
        await writeGuestVault({
          ...guest,
          activeBudget: null,
          pastBudgets: nextPast,
          transactions: [],
        });
        setPastBudgets(nextPast);
        setBudget(null);
        setTransactions([]);
        return {
          summary,
          recommendedCarryOverCents: carryOverRest ? Math.max(0, summary.restCents) : 0,
        };
      }

      if (!user || budget.userId !== user.id) throw new Error('Budget ownership mismatch');
      assertMutationAllowed(`budget-write:${user.id}`);
      const callerUserId = user.id;

      const { error: finishErr } = await supabase
        .from('budgets')
        .update({
          status: 'completed',
          finished_at: finishedBudget.finishedAt,
        })
        .eq('id', budget.id)
        .eq('user_id', callerUserId);

      if (finishErr && isMissingExtendedColumn(finishErr)) {
        // Legacy DB fallback: set end_date to yesterday so it drops out of active query
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const yKey = toDateInputValue(yesterday);
        await supabase
          .from('budgets')
          .update({
            end_date: yKey < budget.startDate ? budget.startDate : yKey,
          })
          .eq('id', budget.id)
          .eq('user_id', callerUserId);
      } else if (finishErr) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          await enqueueOfflineOp({
            id: generateId(),
            userId: callerUserId,
            kind: 'upsert_budget',
            budget: finishedBudget,
            queuedAt: Date.now(),
          });
        } else {
          throw finishErr;
        }
      }

      setPastBudgets([finishedBudget, ...pastBudgets]);
      setBudget(null);
      setTransactions([]);
      markFetched(`budget:${callerUserId}`);
      void setCachedBudget(callerUserId, null);

      return {
        summary,
        recommendedCarryOverCents: carryOverRest ? Math.max(0, summary.restCents) : 0,
      };
    },
    [budget, isGuest, user, pastBudgets, setBudget, setPastBudgets, setTransactions]
  );

  return {
    budget,
    pastBudgets,
    fetchBudget,
    fetchPastBudgets,
    createBudget,
    updateBudget,
    updateBudgetAmount,
    finishBudgetEarly,
    error,
    clearError,
  };
}
