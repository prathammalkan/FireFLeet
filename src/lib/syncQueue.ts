/**
 * src/lib/syncQueue.ts
 *
 * Offline-first mutation outbox flusher for authenticated Supabase sessions.
 * Preserves account ownership boundaries and uses client_tx_id idempotency
 * so intermittent Android mobile connections never duplicate or lose expenses.
 */

import { getSupabaseBrowserClient } from './supabase';
import {
  appendUserOutboxOp,
  clearGuestVault,
  readGuestVault,
  readUserOutbox,
  setGuestModeFlag,
  writeUserOutbox,
  type SyncOperation,
} from './localVault';
import { useStore, type Budget, type Category, type Transaction } from './store';

const supabase = getSupabaseBrowserClient();

let activeFlushPromise: Promise<number> | null = null;

export async function enqueueOfflineOp(op: SyncOperation): Promise<void> {
  const count = await appendUserOutboxOp(op.userId, op);
  if (useStore.getState().currentUser?.id === op.userId) {
    useStore.getState().setPendingSyncCount(count);
  }
}

export async function flushUserOutbox(userId: string): Promise<number> {
  if (!userId) return 0;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const queued = await readUserOutbox(userId);
    useStore.getState().setPendingSyncCount(queued.length);
    return queued.length;
  }

  if (activeFlushPromise) return activeFlushPromise;

  activeFlushPromise = (async () => {
    try {
      const queue = await readUserOutbox(userId);
      if (queue.length === 0) {
        useStore.getState().setPendingSyncCount(0);
        return 0;
      }

      const remaining: SyncOperation[] = [];
      let failed = false;

      for (const op of queue) {
        if (failed || useStore.getState().currentUser?.id !== userId) {
          remaining.push(op);
          continue;
        }

        try {
          if (op.kind === 'upsert_budget') {
            const b = op.budget;
            const { error } = await supabase.from('budgets').upsert({
              id: b.id,
              user_id: userId,
              amount: b.amount,
              currency: b.currency,
              period_type: b.periodType,
              start_date: b.startDate,
              end_date: b.endDate,
              status: b.status ?? 'active',
              finished_at: b.finishedAt ?? null,
              distribution_strategy: b.distributionStrategy ?? 'even',
              carryover_cents: b.carryOverCents ?? 0,
              auto_add_rest: b.autoAddRest ?? true,
            });
            if (error) throw error;
          } else if (op.kind === 'upsert_transaction') {
            const t = op.tx;
            const { error } = await supabase.from('transactions').upsert({
              id: t.id,
              user_id: userId,
              budget_id: t.budgetId,
              amount: t.amount,
              category: t.category,
              comment: t.comment,
              created_at: t.created_at,
              entry_type: t.entryType ?? 'expense',
              client_tx_id: t.clientTxId ?? t.id,
            });
            if (error) throw error;
          } else if (op.kind === 'delete_transaction') {
            const { error } = await supabase
              .from('transactions')
              .delete()
              .eq('id', op.transactionId)
              .eq('user_id', userId);
            if (error) throw error;
          } else if (op.kind === 'upsert_category') {
            const c = op.category;
            const { error } = await supabase.from('categories').upsert({
              id: c.id,
              user_id: userId,
              name: c.name,
              emoji: c.emoji,
              color: c.color,
              slug: c.slug ?? c.id,
              usage_count: c.usageCount ?? 0,
              last_used_at: c.lastUsedAt ?? null,
              is_archived: c.isArchived ?? false,
            });
            if (error) throw error;
          }
        } catch {
          failed = true;
          remaining.push(op);
        }
      }

      await writeUserOutbox(userId, remaining);
      if (useStore.getState().currentUser?.id === userId) {
        useStore.getState().setPendingSyncCount(remaining.length);
      }
      return remaining.length;
    } finally {
      activeFlushPromise = null;
    }
  })();

  return activeFlushPromise;
}

/**
 * Migrate offline Guest Mode budgets & transactions cleanly into an authenticated
 * Supabase account when a guest decides to enable cloud sync.
 */
export async function migrateGuestVaultToCloud(userId: string): Promise<{
  migratedBudgets: number;
  migratedTransactions: number;
}> {
  if (!userId) return { migratedBudgets: 0, migratedTransactions: 0 };
  const guest = await readGuestVault();
  const budgetsToUpload: Budget[] = [
    ...(guest.activeBudget ? [guest.activeBudget] : []),
    ...guest.pastBudgets,
  ];
  const txsToUpload: Transaction[] = guest.transactions;

  if (budgetsToUpload.length === 0 && txsToUpload.length === 0) {
    setGuestModeFlag(false);
    return { migratedBudgets: 0, migratedTransactions: 0 };
  }

  for (const b of budgetsToUpload) {
    const { error } = await supabase.from('budgets').upsert({
      id: b.id,
      user_id: userId,
      amount: b.amount,
      currency: b.currency,
      period_type: b.periodType,
      start_date: b.startDate,
      end_date: b.endDate,
      status: b.status ?? 'active',
      finished_at: b.finishedAt ?? null,
      distribution_strategy: b.distributionStrategy ?? 'even',
      carryover_cents: b.carryOverCents ?? 0,
      auto_add_rest: b.autoAddRest ?? true,
    });
    if (error) throw error;
  }

  if (txsToUpload.length > 0) {
    const rows = txsToUpload.map((t) => ({
      id: t.id,
      user_id: userId,
      budget_id: t.budgetId,
      amount: t.amount,
      category: t.category,
      comment: t.comment,
      created_at: t.created_at,
      entry_type: t.entryType ?? 'expense',
      client_tx_id: t.clientTxId ?? t.id,
    }));
    const { error } = await supabase.from('transactions').upsert(rows);
    if (error) throw error;
  }

  const customCats = guest.categories.filter((c: Category) => c.isCustom);
  for (const c of customCats) {
    await supabase.from('categories').upsert({
      id: c.id,
      user_id: userId,
      name: c.name,
      emoji: c.emoji,
      color: c.color,
      slug: c.slug ?? c.id,
      usage_count: c.usageCount ?? 0,
      last_used_at: c.lastUsedAt ?? null,
      is_archived: c.isArchived ?? false,
    });
  }

  await clearGuestVault();
  setGuestModeFlag(false);
  return {
    migratedBudgets: budgetsToUpload.length,
    migratedTransactions: txsToUpload.length,
  };
}
