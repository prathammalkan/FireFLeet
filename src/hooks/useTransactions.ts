'use client';

import { useCallback, useEffect, useState } from 'react';
import { getSupabaseBrowserClient } from '@/lib/supabase';
import {
  useStore,
  type Transaction,
  type TransactionEntryType,
} from '@/lib/store';
import { pendingDeleteTimers, pendingDeletes } from '@/lib/pendingDeletes';
import { useAuth } from './useAuth';
import { generateId, validateAmount } from '@/lib/utils';
import { getCachedTransactions, setCachedTransactions } from '@/lib/cache';
import { readGuestVault, writeGuestVault } from '@/lib/localVault';
import { enqueueOfflineOp } from '@/lib/syncQueue';
import {
  assertMutationAllowed,
  dedupeInFlight,
  markFetched,
  shouldRevalidate,
} from '@/lib/rateLimit';

const supabase = getSupabaseBrowserClient();

const TX_REVALIDATE_COOLDOWN_MS = 2 * 60 * 1000;
const TX_PAGE_SIZE = 500;
const TX_MAX_PAGES = 20;

function normalizeCategory(raw: unknown): string {
  const val = String(raw || 'other')
    .trim()
    .toLowerCase()
    .slice(0, 50);
  return val || 'other';
}

function isMissingTxExtendedColumn(error: { message?: string } | null): boolean {
  const msg = error?.message?.toLowerCase() ?? '';
  return (
    msg.includes('column') &&
    (msg.includes('entry_type') || msg.includes('client_tx_id'))
  );
}

interface TransactionRow {
  id: string;
  amount: string | number;
  category: string | null;
  comment: string | null;
  created_at: string;
  user_id: string;
  budget_id: string | null;
  entry_type?: string | null;
  client_tx_id?: string | null;
}

export function useTransactions() {
  const { user, isGuest } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const clearError = useCallback(() => setError(null), []);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const clearDeleteError = useCallback(() => setDeleteError(null), []);
  const budget = useStore((s) => s.budget);
  const addTx = useStore((s) => s.addTransaction);
  const deleteTx = useStore((s) => s.deleteTransaction);
  const updateTx = useStore((s) => s.updateTransaction);
  const setTransactions = useStore((s) => s.setTransactions);
  const recordCategoryUsage = useStore((s) => s.recordCategoryUsage);

  const normaliseRow = (t: TransactionRow): Transaction => {
    const amount = Number(t.amount);
    const entryType: TransactionEntryType =
      t.entry_type === 'refund' ? 'refund' : 'expense';
    return {
      id: String(t.id),
      amount: isFinite(amount) ? amount : 0,
      category: normalizeCategory(t.category),
      comment: t.comment ? String(t.comment).slice(0, 200) : null,
      created_at: String(t.created_at),
      userId: String(t.user_id),
      budgetId: String(t.budget_id),
      entryType,
      clientTxId: t.client_tx_id ? String(t.client_tx_id) : undefined,
    };
  };

  const persistGuestTransactions = useCallback(async (nextTxs: Transaction[]) => {
    const guest = await readGuestVault();
    await writeGuestVault({
      ...guest,
      transactions: nextTxs,
      categories: useStore.getState().categories,
    });
  }, []);

  const fetchTransactions = useCallback(
    async (force = false) => {
      if (isGuest) {
        const guest = await readGuestVault();
        setError(null);
        setTransactions(
          guest.transactions.filter((t) => !budget || t.budgetId === budget.id)
        );
        return;
      }

      if (!user || !budget) return;
      if (budget.userId !== user.id) {
        setTransactions([]);
        return;
      }

      const callerUserId = user.id;
      const callerBudgetId = budget.id;
      const fetchKey = `tx:${callerUserId}:${callerBudgetId}`;

      if (!force && !shouldRevalidate(fetchKey, TX_REVALIDATE_COOLDOWN_MS)) {
        return;
      }

      await dedupeInFlight(fetchKey, async () => {
        try {
          const allRows: TransactionRow[] = [];
          for (let page = 0; page < TX_MAX_PAGES; page += 1) {
            const from = page * TX_PAGE_SIZE;
            const to = from + TX_PAGE_SIZE - 1;

            let data: unknown[] | null = null;
            let dbError: { message?: string } | null = null;

            const extended = await supabase
              .from('transactions')
              .select(
                'id, amount, category, comment, created_at, user_id, budget_id, entry_type, client_tx_id'
              )
              .eq('user_id', callerUserId)
              .eq('budget_id', callerBudgetId)
              .order('created_at', { ascending: false })
              .range(from, to);

            if (extended.error && isMissingTxExtendedColumn(extended.error)) {
              const legacy = await supabase
                .from('transactions')
                .select('id, amount, category, comment, created_at, user_id, budget_id')
                .eq('user_id', callerUserId)
                .eq('budget_id', callerBudgetId)
                .order('created_at', { ascending: false })
                .range(from, to);
              data = legacy.data;
              dbError = legacy.error;
            } else {
              data = extended.data;
              dbError = extended.error;
            }

            const currentState = useStore.getState();
            if (
              currentState.currentUser?.id !== callerUserId ||
              currentState.budget?.id !== callerBudgetId
            ) {
              return;
            }

            if (dbError) {
              console.warn('fetchTransactions: database request failed', dbError.message);
              const cached = await getCachedTransactions(callerUserId, callerBudgetId);
              if (cached) {
                setTransactions(cached.filter((t) => !pendingDeletes.has(t.id)));
                setError(null);
                return;
              }
              setError('Could not load expenses. Check your connection and retry.');
              return;
            }

            if (!data || data.length === 0) break;
            allRows.push(...(data as TransactionRow[]));
            if (data.length < TX_PAGE_SIZE) break;
          }

          const normalised = allRows
            .filter((t: TransactionRow) => !pendingDeletes.has(String(t.id)))
            .filter(
              (t: TransactionRow) =>
                String(t.user_id) === callerUserId &&
                String(t.budget_id) === callerBudgetId
            )
            .map((t: TransactionRow) => normaliseRow(t));

          setError(null);
          setTransactions(normalised);
          markFetched(fetchKey);
          void setCachedTransactions(callerUserId, callerBudgetId, normalised);
        } catch (err) {
          const currentState = useStore.getState();
          if (
            currentState.currentUser?.id !== callerUserId ||
            currentState.budget?.id !== callerBudgetId
          ) {
            return;
          }
          console.warn(
            'fetchTransactions: unexpected failure',
            err instanceof Error ? err.message : 'unknown'
          );
          setError('Could not load expenses. Check your connection and retry.');
        }
      });
    },
    [isGuest, user, budget, setTransactions]
  );

  useEffect(() => {
    if (isGuest) {
      if (!budget) return;
      void (async () => {
        const guest = await readGuestVault();
        if (useStore.getState().currentUser) return;
        setTransactions(guest.transactions.filter((t) => t.budgetId === budget.id));
      })();
      return;
    }

    if (!user || !budget) return;
    if (budget.userId !== user.id) {
      setTransactions([]);
      return;
    }

    let cancelled = false;

    async function hydrate() {
      if (!user || !budget) return;
      const hydrateUserId = user.id;
      const hydrateBudgetId = budget.id;
      const fetchKey = `tx:${hydrateUserId}:${hydrateBudgetId}`;

      if (!shouldRevalidate(fetchKey, TX_REVALIDATE_COOLDOWN_MS)) {
        const inMemory = useStore.getState().transactions;
        if (inMemory.length > 0 && inMemory[0]?.budgetId === hydrateBudgetId) {
          return;
        }
      }

      const cached = await getCachedTransactions(hydrateUserId, hydrateBudgetId);
      const state = useStore.getState();
      if (
        state.currentUser?.id !== hydrateUserId ||
        state.budget?.id !== hydrateBudgetId ||
        cancelled
      ) {
        return;
      }
      if (cached !== null) {
        const filtered = cached.filter((t) => !pendingDeletes.has(t.id));
        setTransactions(filtered);
        markFetched(fetchKey);
        return;
      }
      await fetchTransactions(true);
    }

    void hydrate();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, budget?.id, isGuest]);

  const addTransaction = useCallback(
    async ({
      amount,
      category,
      comment,
      entryType = 'expense',
      createdAt,
    }: {
      amount: number;
      category: string;
      comment: string | null;
      entryType?: TransactionEntryType;
      createdAt?: string;
    }) => {
      if (!budget) throw new Error('No active budget');
      if (!user && !isGuest) throw new Error('Not authenticated');

      const amountError = validateAmount(amount);
      if (amountError) throw new Error(amountError);

      const safeCategory = normalizeCategory(category);
      const safeComment = comment ? String(comment).trim().slice(0, 200) : null;
      const safeAmount = Math.round(amount * 100) / 100;
      const safeType: TransactionEntryType = entryType === 'refund' ? 'refund' : 'expense';
      const safeCreatedAt = createdAt ?? new Date().toISOString();
      const txId = generateId();

      if (typeof navigator !== 'undefined') navigator.vibrate?.(10);

      if (isGuest) {
        const created: Transaction = {
          id: txId,
          amount: safeAmount,
          category: safeCategory,
          comment: safeComment,
          created_at: safeCreatedAt,
          userId: 'guest-local',
          budgetId: budget.id,
          entryType: safeType,
          clientTxId: txId,
        };
        addTx(created);
        recordCategoryUsage(safeCategory);
        await persistGuestTransactions(useStore.getState().transactions);
        return;
      }

      if (!user || budget.userId !== user.id) throw new Error('Budget ownership mismatch');
      assertMutationAllowed(`tx-write:${user.id}`);

      const callerUserId = user.id;
      const callerBudgetId = budget.id;

      const optimistic: Transaction = {
        id: txId,
        amount: safeAmount,
        category: safeCategory,
        comment: safeComment,
        created_at: safeCreatedAt,
        userId: callerUserId,
        budgetId: callerBudgetId,
        entryType: safeType,
        clientTxId: txId,
      };
      addTx(optimistic);
      recordCategoryUsage(safeCategory);

      // If offline, queue directly in account-isolated outbox so user never gets blocked
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await enqueueOfflineOp({
          id: generateId(),
          userId: callerUserId,
          kind: 'upsert_transaction',
          tx: optimistic,
          queuedAt: Date.now(),
        });
        void setCachedTransactions(
          callerUserId,
          callerBudgetId,
          useStore.getState().transactions
        );
        return;
      }

      const extendedRes = await supabase
        .from('transactions')
        .insert({
          id: txId,
          user_id: callerUserId,
          budget_id: callerBudgetId,
          amount: safeAmount,
          category: safeCategory,
          comment: safeComment,
          created_at: safeCreatedAt,
          entry_type: safeType,
          client_tx_id: txId,
        })
        .select(
          'id, amount, category, comment, created_at, user_id, budget_id, entry_type, client_tx_id'
        )
        .single();

      let data: TransactionRow | null = extendedRes.data as TransactionRow | null;
      let insertErr: { message?: string } | null = extendedRes.error;

      if (insertErr && isMissingTxExtendedColumn(insertErr)) {
        const legacyRes = await supabase
          .from('transactions')
          .insert({
            id: txId,
            user_id: callerUserId,
            budget_id: callerBudgetId,
            amount: safeAmount,
            category: safeCategory,
            comment: safeComment,
            created_at: safeCreatedAt,
          })
          .select('id, amount, category, comment, created_at, user_id, budget_id')
          .single();
        data = legacyRes.data as TransactionRow | null;
        insertErr = legacyRes.error;
      }

      const postState = useStore.getState();
      if (
        postState.currentUser?.id !== callerUserId ||
        postState.budget?.id !== callerBudgetId
      ) {
        return;
      }

      if (insertErr || !data) {
        // Queue on transient network error instead of losing user entry
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          await enqueueOfflineOp({
            id: generateId(),
            userId: callerUserId,
            kind: 'upsert_transaction',
            tx: optimistic,
            queuedAt: Date.now(),
          });
          void setCachedTransactions(
            callerUserId,
            callerBudgetId,
            useStore.getState().transactions
          );
          return;
        }
        deleteTx(txId);
        throw insertErr ?? new Error('Insert failed');
      }

      const confirmed = normaliseRow(data);
      updateTx(txId, confirmed);

      const currentTxs = useStore.getState().transactions;
      markFetched(`tx:${callerUserId}:${callerBudgetId}`);
      void setCachedTransactions(callerUserId, callerBudgetId, currentTxs);
    },
    [
      budget,
      user,
      isGuest,
      addTx,
      deleteTx,
      updateTx,
      recordCategoryUsage,
      persistGuestTransactions,
    ]
  );

  /**
   * Edit an existing transaction (Buckwheat-style tap-to-edit).
   */
  const editTransaction = useCallback(
    async (
      id: string,
      patch: {
        amount: number;
        category: string;
        comment: string | null;
        entryType?: TransactionEntryType;
        created_at?: string;
      }
    ) => {
      const currentTxs = useStore.getState().transactions;
      const existing = currentTxs.find((t) => t.id === id);
      if (!existing) throw new Error('Transaction not found');
      if (!user && !isGuest) throw new Error('Not authenticated');

      const amountErr = validateAmount(patch.amount);
      if (amountErr) throw new Error(amountErr);

      const updated: Transaction = {
        ...existing,
        amount: Math.round(patch.amount * 100) / 100,
        category: normalizeCategory(patch.category),
        comment: patch.comment ? String(patch.comment).trim().slice(0, 200) : null,
        entryType: patch.entryType ?? existing.entryType ?? 'expense',
        created_at: patch.created_at ?? existing.created_at,
      };

      updateTx(id, updated);

      if (isGuest) {
        await persistGuestTransactions(useStore.getState().transactions);
        return;
      }

      if (!user || existing.userId !== user.id) throw new Error('Ownership mismatch');
      assertMutationAllowed(`tx-write:${user.id}`);
      const callerUserId = user.id;
      const callerBudgetId = existing.budgetId;

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await enqueueOfflineOp({
          id: generateId(),
          userId: callerUserId,
          kind: 'upsert_transaction',
          tx: updated,
          queuedAt: Date.now(),
        });
        void setCachedTransactions(callerUserId, callerBudgetId, useStore.getState().transactions);
        return;
      }

      const { error: dbErr } = await supabase
        .from('transactions')
        .update({
          amount: updated.amount,
          category: updated.category,
          comment: updated.comment,
          entry_type: updated.entryType,
          created_at: updated.created_at,
        })
        .eq('id', id)
        .eq('user_id', callerUserId);

      if (dbErr && isMissingTxExtendedColumn(dbErr)) {
        const legacy = await supabase
          .from('transactions')
          .update({
            amount: updated.amount,
            category: updated.category,
            comment: updated.comment,
            created_at: updated.created_at,
          })
          .eq('id', id)
          .eq('user_id', callerUserId);
        if (legacy.error) {
          updateTx(id, existing);
          throw legacy.error;
        }
      } else if (dbErr) {
        updateTx(id, existing);
        throw dbErr;
      }

      markFetched(`tx:${callerUserId}:${callerBudgetId}`);
      void setCachedTransactions(callerUserId, callerBudgetId, useStore.getState().transactions);
    },
    [user, isGuest, updateTx, persistGuestTransactions]
  );

  const deleteTransaction = useCallback(
    (id: string) => {
      const safeId = String(id);
      const transactions = useStore.getState().transactions;
      const tx = transactions.find((t) => t.id === safeId);

      if (!tx || (!user && !isGuest)) return;
      if (user) assertMutationAllowed(`tx-write:${user.id}`);

      const callerUserId = user?.id ?? 'guest-local';
      const callerBudgetId = budget?.id ?? tx.budgetId;

      const previousTimer = pendingDeleteTimers.get(safeId);
      if (previousTimer) clearTimeout(previousTimer);
      pendingDeletes.set(safeId, tx);
      setDeleteError(null);

      deleteTx(safeId);

      const timer = setTimeout(async () => {
        if (!pendingDeletes.has(safeId)) return;
        pendingDeletes.delete(safeId);
        pendingDeleteTimers.delete(safeId);

        if (isGuest) {
          await persistGuestTransactions(useStore.getState().transactions);
          return;
        }

        if (useStore.getState().currentUser?.id !== callerUserId) return;

        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          await enqueueOfflineOp({
            id: generateId(),
            userId: callerUserId,
            kind: 'delete_transaction',
            transactionId: safeId,
            queuedAt: Date.now(),
          });
          if (callerBudgetId) {
            void setCachedTransactions(
              callerUserId,
              callerBudgetId,
              useStore.getState().transactions
            );
          }
          return;
        }

        try {
          const { error: dbErr } = await supabase
            .from('transactions')
            .delete()
            .eq('id', safeId)
            .eq('user_id', callerUserId);
          if (dbErr) throw dbErr;

          if (useStore.getState().currentUser?.id !== callerUserId) return;

          if (callerBudgetId) {
            void setCachedTransactions(
              callerUserId,
              callerBudgetId,
              useStore.getState().transactions
            );
          }
        } catch (e) {
          console.warn('deleteTransaction: DB delete threw', e);
          if (useStore.getState().currentUser?.id !== callerUserId) return;
          useStore.setState((state) =>
            state.transactions.some((t) => t.id === tx.id)
              ? state
              : { transactions: [tx, ...state.transactions] }
          );
          setDeleteError('Could not delete that expense. It was restored.');
        }
      }, 5500);
      pendingDeleteTimers.set(safeId, timer);
    },
    [deleteTx, user, isGuest, budget, persistGuestTransactions]
  );

  const restoreTransaction = useCallback((id: string) => {
    const safeId = String(id);
    const tx = pendingDeletes.get(safeId);
    if (tx) {
      const timer = pendingDeleteTimers.get(safeId);
      if (timer) clearTimeout(timer);
      pendingDeleteTimers.delete(safeId);
      pendingDeletes.delete(safeId);
      useStore.setState((state) =>
        state.transactions.some((t) => t.id === tx.id)
          ? state
          : { transactions: [tx, ...state.transactions] }
      );
      setDeleteError(null);
    }
  }, []);

  return {
    fetchTransactions,
    addTransaction,
    editTransaction,
    deleteTransaction,
    restoreTransaction,
    error,
    clearError,
    deleteError,
    clearDeleteError,
  };
}
