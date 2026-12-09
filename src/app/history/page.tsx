'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Search, X, Archive } from 'lucide-react';
import { Navigation } from '@/components/ui/Navigation';
import { UndoToast } from '@/components/ui/UndoToast';
import { TransactionItem } from '@/components/budget/TransactionItem';
import { EditTransactionSheet } from '@/components/budget/EditTransactionSheet';
import { useStore, type Transaction } from '@/lib/store';
import { useRequireAuth } from '@/hooks/useRequireAuth';
import { useTransactions } from '@/hooks/useTransactions';
import { useBudget } from '@/hooks/useBudget';
import { useCategories } from '@/hooks/useCategories';
import {
  groupTransactionsByDate,
  formatCurrency,
  formatDate,
  getSpentAmount,
} from '@/lib/utils';

export default function HistoryPage() {
  const { loading: authLoading, hasAccess } = useRequireAuth();
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [filterCat, setFilterCat] = useState<string | null>(null);
  const [filterType, setFilterType] = useState<'all' | 'expense' | 'refund'>('all');
  const [showPastCycles, setShowPastCycles] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const transactions = useStore((s) => s.transactions);
  const budget = useStore((s) => s.budget);
  const pastBudgets = useStore((s) => s.pastBudgets);
  const theme = useStore((s) => s.theme);

  const { sortedCategories } = useCategories();
  const {
    fetchTransactions,
    deleteTransaction,
    restoreTransaction,
    error: txError,
    deleteError,
    clearDeleteError,
  } = useTransactions();
  const { fetchBudget, fetchPastBudgets, error: budgetError } = useBudget();

  useEffect(() => {
    if (hasAccess) void fetchPastBudgets();
  }, [hasAccess, fetchPastBudgets]);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    };
  }, []);

  const handleDelete = useCallback(
    (id: string) => {
      navigator?.vibrate?.(10);
      deleteTransaction(id);
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
      setPendingDeleteId(id);
      undoTimerRef.current = setTimeout(() => setPendingDeleteId(null), 5000);
    },
    [deleteTransaction]
  );

  const handleUndo = useCallback(() => {
    if (!pendingDeleteId) return;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    restoreTransaction(pendingDeleteId);
    setPendingDeleteId(null);
  }, [pendingDeleteId, restoreTransaction]);

  const dismissUndo = useCallback(() => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setPendingDeleteId(null);
  }, []);

  if (authLoading || !hasAccess) {
    return (
      <div className="page-root">
        <div
          className="px-5 pb-3"
          style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 16px)' }}
        >
          <div className="skeleton w-28 h-7 mb-4" />
          <div className="skeleton w-full h-20 rounded-2xl mb-3" />
          <div className="skeleton w-full h-[72px] rounded-2xl mb-2" />
        </div>
        <Navigation />
      </div>
    );
  }

  const filtered = transactions.filter((t) => {
    const matchSearch = search
      ? t.comment?.toLowerCase().includes(search.toLowerCase()) ||
        t.category.toLowerCase().includes(search.toLowerCase())
      : true;
    const matchCat = filterCat ? t.category === filterCat : true;
    const tType = t.entryType === 'refund' ? 'refund' : 'expense';
    const matchType = filterType === 'all' ? true : tType === filterType;
    return matchSearch && matchCat && matchType;
  });

  const groups = groupTransactionsByDate(filtered);
  const total = getSpentAmount(filtered);
  const hasFilters = Boolean(search || filterCat || filterType !== 'all');

  return (
    <div className="page-root">
      <div
        className="sticky-header px-5 pb-3"
        style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 16px)' }}
      >
        <div className="flex items-center justify-between mb-3">
          <h1 className="text-xl font-black text-white">History</h1>
          <div className="flex items-center gap-2">
            {pastBudgets.length > 0 && (
              <button
                type="button"
                onClick={() => setShowPastCycles((v) => !v)}
                className={`px-3 h-9 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors ${
                  showPastCycles
                    ? 'bg-[#f97316] border-[#f97316] text-white'
                    : 'bg-[#13131a] border-[#1f1f2e] text-[#9ca3af]'
                }`}
              >
                <Archive className="w-3.5 h-3.5" />
                Cycles ({pastBudgets.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSearchOpen((v) => !v);
                if (searchOpen) setSearch('');
              }}
              aria-label={searchOpen ? 'Close search' : 'Search expenses'}
              className="w-9 h-9 rounded-xl bg-[#13131a] border border-[#1f1f2e] flex items-center justify-center text-[#9ca3af] active:bg-[#1a1a24] transition-colors"
            >
              {searchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <AnimatePresence>
          {searchOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="overflow-hidden mb-3"
            >
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9ca3af] pointer-events-none" />
                <input
                  autoFocus
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search notes or tags…"
                  className="w-full h-10 bg-[#13131a] border border-[#1f1f2e] rounded-xl pl-10 pr-4 text-white placeholder:text-[#4b5563] outline-none focus:border-[#f97316] transition-colors"
                  style={{ fontSize: 16 }}
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Type filter */}
        <div className="flex gap-2 mb-2">
          {(['all', 'expense', 'refund'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setFilterType(t)}
              className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                filterType === t
                  ? t === 'refund'
                    ? 'bg-[#22c55e]/20 text-[#22c55e] border border-[#22c55e]/40'
                    : 'bg-[#f97316]/20 text-[#f97316] border border-[#f97316]/40'
                  : 'bg-[#13131a] text-[#9ca3af] border border-[#1f1f2e]'
              }`}
            >
              {t === 'all' ? 'All' : t === 'expense' ? 'Expenses' : 'Refunds'}
            </button>
          ))}
        </div>

        {/* Category filters */}
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => setFilterCat(null)}
            className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
              !filterCat
                ? 'bg-[#f97316] text-white'
                : 'bg-[#13131a] text-[#9ca3af] border border-[#1f1f2e]'
            }`}
          >
            All Tags
          </button>
          {sortedCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setFilterCat(filterCat === cat.id ? null : cat.id)}
              className="shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors flex items-center gap-1"
              style={
                filterCat === cat.id
                  ? {
                      background: cat.color + '22',
                      border: `1px solid ${cat.color}50`,
                      color: theme === 'light' ? '#0f172a' : '#fff',
                    }
                  : { background: '#13131a', border: '1px solid #1f1f2e', color: '#9ca3af' }
              }
            >
              {cat.emoji} {cat.name}
            </button>
          ))}
        </div>
      </div>

      <div className="px-5 pt-4 pb-4">
        {showPastCycles && pastBudgets.length > 0 && (
          <div className="mb-4 bg-[#13131a] border border-[#1f1f2e] rounded-2xl p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-[#9ca3af] mb-3">
              Archived Budget Cycles
            </p>
            <div className="flex flex-col gap-2">
              {pastBudgets.map((pb) => (
                <div
                  key={pb.id}
                  className="flex items-center justify-between py-2 border-b border-[#1f1f2e] last:border-none"
                >
                  <div>
                    <p className="text-sm font-bold text-white">
                      {formatCurrency(pb.amount, pb.currency)} ({pb.periodType})
                    </p>
                    <p className="text-xs text-[#9ca3af]">
                      {formatDate(pb.startDate)} → {formatDate(pb.endDate)}
                    </p>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#22c55e]/15 text-[#22c55e] font-bold uppercase">
                    {pb.status ?? 'completed'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {(budgetError || txError) && (
          <div
            role="alert"
            className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-[#ef4444]/30 bg-[#3a1515] px-4 py-3 text-sm text-[#fecaca]"
          >
            <span>{budgetError ?? txError}</span>
            <button
              type="button"
              onClick={() => {
                if (budgetError) void fetchBudget(true);
                if (txError) void fetchTransactions(true);
              }}
              className="shrink-0 font-bold text-white underline"
            >
              Retry
            </button>
          </div>
        )}
        {deleteError && (
          <div
            role="alert"
            className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-[#ef4444]/30 bg-[#3a1515] px-4 py-3 text-sm text-[#fecaca]"
          >
            <span>{deleteError}</span>
            <button onClick={clearDeleteError} className="shrink-0 font-bold text-white">
              Dismiss
            </button>
          </div>
        )}
        {filtered.length > 0 && (
          <div className="mb-4 p-4 rounded-2xl bg-[#13131a] border border-[#1f1f2e]">
            <p className="text-xs text-[#9ca3af] font-semibold uppercase tracking-wider">
              {filtered.length} transaction{filtered.length !== 1 ? 's' : ''} · Tap any row to edit
            </p>
            <p className="text-xl font-bold text-white mt-0.5">
              {formatCurrency(total, budget?.currency ?? 'INR')} net total
            </p>
          </div>
        )}

        {groups.length === 0 ? (
          <div className="text-center py-16">
            <div className="text-4xl mb-3">🔍</div>
            <p className="text-white font-semibold">No transactions found</p>
            <p className="text-[#9ca3af] text-sm mt-1">
              {hasFilters ? 'Try a different search or filter' : 'Expenses you log will appear here'}
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setFilterCat(null);
                  setFilterType('all');
                  setSearchOpen(false);
                }}
                className="mt-4 px-4 py-2 rounded-xl border border-[#f97316]/40 text-[#f97316] text-xs font-semibold active:opacity-70"
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {groups.map((group) => (
              <div key={group.date}>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold text-[#9ca3af] uppercase tracking-wider">
                    {group.label}
                  </p>
                  <p className="text-xs text-[#9ca3af]">
                    {formatCurrency(group.total, budget?.currency ?? 'INR')}
                  </p>
                </div>
                <div className="flex flex-col gap-2">
                  {group.transactions.map((t) => (
                    <TransactionItem
                      key={t.id}
                      transaction={t}
                      currency={budget?.currency ?? 'INR'}
                      onDelete={handleDelete}
                      onEdit={setEditingTx}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <AnimatePresence>
        {pendingDeleteId && (
          <UndoToast message="Transaction deleted" onUndo={handleUndo} onDismiss={dismissUndo} />
        )}
      </AnimatePresence>

      <EditTransactionSheet
        transaction={editingTx}
        onClose={() => setEditingTx(null)}
        onDeleted={handleDelete}
      />

      <Navigation />
    </div>
  );
}
