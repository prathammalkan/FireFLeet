'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  LogOut,
  Download,
  Upload,
  RefreshCw,
  ChevronRight,
  User,
  TrendingUp,
  AlertTriangle,
  Trash2,
  Sliders,
  CloudUpload,
  EyeOff,
  Calculator,
  LayoutDashboard,
} from 'lucide-react';
import { Navigation } from '@/components/ui/Navigation';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { BudgetLifecycleSheet } from '@/components/budget/BudgetLifecycleSheet';
import { AddToBudgetSheet } from '@/components/budget/AddToBudgetSheet';
import { clearFireFleetLocalStorage, useAuth } from '@/hooks/useAuth';
import { useBudget } from '@/hooks/useBudget';
import { useTransactions } from '@/hooks/useTransactions';
import { useStore, type AppTheme } from '@/lib/store';
import { getSupabaseBrowserClient } from '@/lib/supabase';
import { clearAllCache, clearUserCache } from '@/lib/cache';
import { clearGuestVault, writeGuestVault, readGuestVault } from '@/lib/localVault';
import { clearPendingDeleteTracking } from '@/lib/pendingDeletes';
import { assertMutationAllowed, RateLimitError, resetFetchState } from '@/lib/rateLimit';
import {
  escapeCsvCell,
  formatCurrency,
  parseTransactionsCsv,
} from '@/lib/utils';
import { useRequireAuth } from '@/hooks/useRequireAuth';

export default function SettingsPage() {
  const { user, loading: authLoading, hasAccess, isGuest } = useRequireAuth();
  const { signOut } = useAuth();
  useBudget();
  const { addTransaction } = useTransactions();

  const budget = useStore((s) => s.budget);
  const pastBudgets = useStore((s) => s.pastBudgets);
  const transactions = useStore((s) => s.transactions);
  const categories = useStore((s) => s.categories);
  const theme = useStore((s) => s.theme);
  const setTheme = useStore((s) => s.setTheme);
  const homeLayout = useStore((s) => s.homeLayout);
  const setHomeLayout = useStore((s) => s.setHomeLayout);
  const hideBalances = useStore((s) => s.hideBalances);
  const setHideBalances = useStore((s) => s.setHideBalances);
  const reset = useStore((s) => s.reset);

  const router = useRouter();
  const csvInputRef = useRef<HTMLInputElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  const [loggingOut, setLoggingOut] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [statusMessage, setStatusMessage] = useState<{
    type: 'error' | 'info';
    text: string;
  } | null>(null);
  const [showTopUp, setShowTopUp] = useState(false);
  const [showLifecycle, setShowLifecycle] = useState(false);

  const supabase = getSupabaseBrowserClient();

  async function handleSignOut() {
    setLoggingOut(true);
    await signOut();
    router.replace('/auth');
  }

  async function handleReset() {
    if (resetting) return;
    setResetting(true);
    setStatusMessage(null);
    try {
      if (isGuest) {
        clearPendingDeleteTracking();
        await clearGuestVault();
        reset();
        setConfirmResetOpen(false);
        router.replace('/setup');
        return;
      }

      if (!user) return;
      assertMutationAllowed(`budget-reset:${user.id}`);

      const { error: txErr } = await supabase.from('transactions').delete().eq('user_id', user.id);
      if (txErr) {
        setStatusMessage({ type: 'error', text: 'Failed to reset transactions. Please try again.' });
        setResetting(false);
        setConfirmResetOpen(false);
        return;
      }

      const { error: budgetErr } = await supabase.from('budgets').delete().eq('user_id', user.id);
      if (budgetErr) {
        setStatusMessage({ type: 'error', text: 'Failed to reset budgets. Please try again.' });
        setResetting(false);
        setConfirmResetOpen(false);
        return;
      }

      const { error: catErr } = await supabase.from('categories').delete().eq('user_id', user.id);
      if (catErr) {
        setStatusMessage({ type: 'error', text: 'Failed to reset categories. Please try again.' });
        setResetting(false);
        setConfirmResetOpen(false);
        return;
      }

      clearPendingDeleteTracking();
      resetFetchState();
      await clearUserCache(user.id);
      reset();
      setConfirmResetOpen(false);
      router.replace('/setup');
    } catch (e: unknown) {
      const text =
        e instanceof RateLimitError ? e.message : 'Failed to reset data. Please try again.';
      setStatusMessage({ type: 'error', text });
      setResetting(false);
      setConfirmResetOpen(false);
    }
  }

  async function handleDeleteAccount() {
    if (!user || deletingAccount || deleteConfirmText.trim().toUpperCase() !== 'DELETE') return;
    setDeletingAccount(true);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/account/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'DELETE' }),
      });
      const payload = (await res.json().catch(() => null)) as
        | { deleted?: boolean; error?: string }
        | null;

      if (!res.ok || !payload?.deleted) {
        setStatusMessage({
          type: 'error',
          text: payload?.error ?? 'Could not delete your account. Please try again.',
        });
        setDeletingAccount(false);
        setConfirmDeleteOpen(false);
        setDeleteConfirmText('');
        return;
      }

      clearPendingDeleteTracking();
      resetFetchState();
      await clearUserCache(user.id);
      await clearAllCache();
      clearFireFleetLocalStorage();
      reset();
      await signOut();
      setConfirmDeleteOpen(false);
      router.replace('/auth');
    } catch {
      setStatusMessage({
        type: 'error',
        text: 'Network error while deleting account. Please try again.',
      });
      setDeletingAccount(false);
      setConfirmDeleteOpen(false);
      setDeleteConfirmText('');
    }
  }

  function handleExportCsv() {
    if (transactions.length === 0) {
      setStatusMessage({ type: 'info', text: 'No transactions to export yet.' });
      return;
    }
    setStatusMessage(null);
    const rows = [
      ['Date', 'Category', 'Type', 'Amount', 'Currency', 'Comment'],
      ...transactions.map((t) => [
        new Date(t.created_at).toISOString(),
        t.category,
        t.entryType ?? 'expense',
        t.amount.toString(),
        budget?.currency ?? 'INR',
        t.comment ?? '',
      ]),
    ];
    const csv = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `firefleet-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusMessage({ type: 'info', text: `Exported ${transactions.length} transactions to CSV.` });
  }

  function handleExportJsonBackup() {
    const payload = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      budget,
      pastBudgets,
      transactions,
      categories,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `firefleet-backup-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusMessage({ type: 'info', text: 'Downloaded full JSON backup.' });
  }

  async function handleCsvImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!budget) {
      setStatusMessage({ type: 'error', text: 'Create a budget first before importing CSV rows.' });
      return;
    }
    try {
      const text = await file.text();
      const rows = parseTransactionsCsv(text);
      if (rows.length === 0) {
        setStatusMessage({ type: 'error', text: 'No valid transaction rows found in CSV.' });
        return;
      }
      let imported = 0;
      for (const row of rows.slice(0, 200)) {
        await addTransaction({
          amount: row.amount,
          category: row.category,
          comment: row.comment,
          entryType: row.entryType,
          createdAt: row.created_at,
        });
        imported += 1;
      }
      setStatusMessage({ type: 'info', text: `Imported ${imported} transactions from CSV.` });
    } catch {
      setStatusMessage({ type: 'error', text: 'CSV import failed. Check file formatting.' });
    }
  }

  async function handleJsonRestore(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const raw = JSON.parse(await file.text()) as {
        schemaVersion?: number;
        budget?: typeof budget;
        pastBudgets?: typeof pastBudgets;
        transactions?: typeof transactions;
        categories?: typeof categories;
      };
      if (!raw || raw.schemaVersion !== 1 || !Array.isArray(raw.transactions)) {
        setStatusMessage({ type: 'error', text: 'Invalid FireFleet JSON backup file.' });
        return;
      }
      if (isGuest) {
        const current = await readGuestVault();
        await writeGuestVault({
          ...current,
          activeBudget: raw.budget ?? current.activeBudget,
          pastBudgets: Array.isArray(raw.pastBudgets) ? raw.pastBudgets : current.pastBudgets,
          transactions: raw.transactions,
          categories:
            Array.isArray(raw.categories) && raw.categories.length > 0
              ? raw.categories
              : current.categories,
        });
        useStore.getState().setBudget(raw.budget ?? current.activeBudget);
        useStore.getState().setTransactions(raw.transactions);
        setStatusMessage({
          type: 'info',
          text: `Restored ${raw.transactions.length} transactions locally.`,
        });
      } else {
        setStatusMessage({
          type: 'info',
          text: 'Use CSV import to append transactions to an active cloud budget.',
        });
      }
    } catch {
      setStatusMessage({ type: 'error', text: 'Could not parse JSON backup file.' });
    }
  }

  return (
    <div className="page-root">
      {(authLoading || !hasAccess) && (
        <div className="px-5 pt-6 flex flex-col gap-4">
          <div className="skeleton w-24 h-7" />
          <div className="skeleton w-full h-20 rounded-3xl" />
        </div>
      )}

      {!authLoading && hasAccess && (
        <>
          <div
            className="px-5 pb-4"
            style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 16px)' }}
          >
            <h1 className="text-xl font-black text-white">Settings</h1>
          </div>

          <div className="px-5 flex flex-col gap-4 pb-6">
            {/* Profile or Local Guest Upgrade Banner */}
            <div className="bg-[#13131a] border border-[#1f1f2e] rounded-3xl p-5 flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#f97316] to-[#ea580c] flex items-center justify-center shrink-0">
                <User className="w-7 h-7 text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-bold text-white truncate">
                  {user ? user.email?.split('@')[0] : 'Offline Local Wallet'}
                </p>
                <p className="text-xs text-[#9ca3af] truncate">
                  {user
                    ? user.email
                    : 'Stored safely on this device · Sign in anytime to sync'}
                </p>
              </div>
              {isGuest && (
                <button
                  type="button"
                  onClick={() => router.push('/auth?sync=1')}
                  className="px-3 py-2 rounded-xl bg-[#f97316] text-white text-xs font-bold flex items-center gap-1 shrink-0"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  Sync
                </button>
              )}
            </div>

            {budget && (
              <SettingsSection title="Budget Cycle">
                <SettingsRow
                  label="Total budget"
                  value={formatCurrency(budget.amount, budget.currency)}
                />
                <SettingsRow label="Currency" value={budget.currency} />
                <SettingsRow
                  label="Distribution"
                  value={
                    budget.distributionStrategy === 'carry_next_day'
                      ? 'Carry Next Day'
                      : 'Even Spread'
                  }
                />
                <SettingsRow label="Transactions" value={`${transactions.length}`} />
                <ActionRow
                  icon={<TrendingUp className="w-4 h-4" />}
                  label="Add to Budget"
                  onClick={() => setShowTopUp(true)}
                />
                <ActionRow
                  icon={<Sliders className="w-4 h-4" />}
                  label="Adjust Cycle or Finish Early"
                  onClick={() => setShowLifecycle(true)}
                />
              </SettingsSection>
            )}

            <SettingsSection title="Experience & Appearance">
              <div className="py-3">
                <p className="text-xs text-[#9ca3af] mb-2">Home Screen Mode</p>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'calculator' as const, label: 'Calculator', Icon: Calculator },
                    { id: 'dashboard' as const, label: 'Dashboard', Icon: LayoutDashboard },
                  ].map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setHomeLayout(id)}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 ${
                        homeLayout === id
                          ? 'bg-[#f97316]/15 border-[#f97316] text-white'
                          : 'bg-[#1a1a24] border-[#1f1f2e] text-[#9ca3af]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="py-3">
                <p className="text-xs text-[#9ca3af] mb-2">Theme</p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'dark', label: 'Ember' },
                      { id: 'amoled', label: 'AMOLED' },
                      { id: 'light', label: 'Light' },
                    ] as { id: AppTheme; label: string }[]
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTheme(t.id)}
                      className={`py-2 rounded-xl border text-xs font-bold ${
                        theme === t.id
                          ? 'bg-[#f97316]/15 border-[#f97316] text-white'
                          : 'bg-[#1a1a24] border-[#1f1f2e] text-[#9ca3af]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between py-3">
                <div className="flex items-center gap-3">
                  <EyeOff className="w-4 h-4 text-[#9ca3af]" />
                  <span className="text-white font-medium text-sm">Hide balances (Privacy)</span>
                </div>
                <button
                  type="button"
                  onClick={() => setHideBalances(!hideBalances)}
                  className="relative w-12 h-6 rounded-full transition-colors duration-200"
                  style={{ background: hideBalances ? '#f97316' : '#1f1f2e' }}
                  aria-label="Toggle privacy balance hiding"
                  aria-pressed={hideBalances}
                >
                  <div
                    className="absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform duration-200"
                    style={{ transform: hideBalances ? 'translateX(26px)' : 'translateX(2px)' }}
                  />
                </button>
              </div>
            </SettingsSection>

            {statusMessage && (
              <div
                role={statusMessage.type === 'error' ? 'alert' : 'status'}
                className={`rounded-2xl px-4 py-3 text-sm flex items-center justify-between gap-3 border ${
                  statusMessage.type === 'error'
                    ? 'bg-[#3a1515] border-[#ef4444]/30 text-[#fecaca]'
                    : 'bg-[#13131a] border-[#1f1f2e] text-[#9ca3af]'
                }`}
              >
                <span>{statusMessage.text}</span>
                <button
                  type="button"
                  onClick={() => setStatusMessage(null)}
                  className="text-xs font-bold text-white shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            <SettingsSection title="Backup & Portability">
              <ActionRow
                icon={<Download className="w-4 h-4" />}
                label="Export to CSV"
                onClick={handleExportCsv}
              />
              <ActionRow
                icon={<Upload className="w-4 h-4" />}
                label="Import from CSV"
                onClick={() => csvInputRef.current?.click()}
              />
              <ActionRow
                icon={<Download className="w-4 h-4" />}
                label="Download Full JSON Backup"
                onClick={handleExportJsonBackup}
              />
              {isGuest && (
                <ActionRow
                  icon={<Upload className="w-4 h-4" />}
                  label="Restore from JSON Backup"
                  onClick={() => jsonInputRef.current?.click()}
                />
              )}
              <ActionRow
                icon={
                  resetting ? (
                    <div className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin-slow" />
                  ) : (
                    <RefreshCw className="w-4 h-4" />
                  )
                }
                label={resetting ? 'Resetting…' : 'Reset all data'}
                onClick={() => setConfirmResetOpen(true)}
                danger
              />
              {user && (
                <ActionRow
                  icon={
                    deletingAccount ? (
                      <div className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin-slow" />
                    ) : (
                      <Trash2 className="w-4 h-4" />
                    )
                  }
                  label={deletingAccount ? 'Deleting account…' : 'Delete account permanently'}
                  onClick={() => {
                    setDeleteConfirmText('');
                    setConfirmDeleteOpen(true);
                  }}
                  danger
                />
              )}
            </SettingsSection>

            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => void handleCsvImport(e)}
            />
            <input
              ref={jsonInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => void handleJsonRestore(e)}
            />

            <SettingsSection title="Legal">
              <ActionRow
                icon={<ChevronRight className="w-4 h-4" />}
                label="Privacy Policy"
                onClick={() => router.push('/privacy')}
              />
              <ActionRow
                icon={<ChevronRight className="w-4 h-4" />}
                label="Terms of Service"
                onClick={() => router.push('/terms')}
              />
              <ActionRow
                icon={<ChevronRight className="w-4 h-4" />}
                label="Licenses & Legal"
                onClick={() => router.push('/legal')}
              />
            </SettingsSection>

            {user && (
              <button
                type="button"
                onClick={handleSignOut}
                disabled={loggingOut}
                className="w-full h-14 rounded-2xl bg-[#ef4444]/10 border border-[#ef4444]/20 text-[#ef4444] font-bold flex items-center justify-center gap-2 active:opacity-70 transition-opacity disabled:opacity-50"
              >
                <LogOut className="w-4 h-4" />
                {loggingOut ? 'Signing out…' : 'Sign Out'}
              </button>
            )}

            <p className="text-center text-[#9ca3af] text-xs pb-2">
              FireFleet v2.0.0 · Buckwheat-grade Daily Safe-to-Spend Engine · NisFlow Finance
            </p>
          </div>

          <Navigation />
          <AddToBudgetSheet isOpen={showTopUp} onClose={() => setShowTopUp(false)} />
          <BudgetLifecycleSheet isOpen={showLifecycle} onClose={() => setShowLifecycle(false)} />

          <BottomSheet
            isOpen={confirmResetOpen}
            onClose={() => !resetting && setConfirmResetOpen(false)}
            title="Reset all data?"
          >
            <div className="px-5 py-4 flex flex-col gap-4">
              <div className="flex items-start gap-3 bg-[#ef4444]/10 border border-[#ef4444]/20 rounded-2xl p-4">
                <AlertTriangle className="w-5 h-5 text-[#ef4444] shrink-0 mt-0.5" />
                <p className="text-sm text-[#9ca3af] leading-relaxed">
                  This permanently deletes all your budgets, transactions, custom tags, and cached
                  data on this device. This cannot be undone.
                </p>
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={resetting}
                  onClick={() => setConfirmResetOpen(false)}
                  className="flex-1 h-12 rounded-2xl bg-[#1a1a24] border border-[#1f1f2e] text-white font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={resetting}
                  onClick={handleReset}
                  className="flex-1 h-12 rounded-2xl bg-[#ef4444] text-white font-bold"
                >
                  {resetting ? 'Resetting…' : 'Delete Everything'}
                </button>
              </div>
            </div>
          </BottomSheet>

          <BottomSheet
            isOpen={confirmDeleteOpen}
            onClose={() => !deletingAccount && setConfirmDeleteOpen(false)}
            title="Delete your account?"
          >
            <div className="px-5 py-4 flex flex-col gap-4">
              <div className="flex items-start gap-3 bg-[#ef4444]/10 border border-[#ef4444]/20 rounded-2xl p-4">
                <AlertTriangle className="w-5 h-5 text-[#ef4444] shrink-0 mt-0.5" />
                <p className="text-sm text-[#9ca3af] leading-relaxed">
                  This permanently deletes your FireFleet account, login credentials, all budgets,
                  all transactions, and all local device cache. Type{' '}
                  <strong className="text-white">DELETE</strong> to confirm.
                </p>
              </div>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="Type DELETE to confirm"
                aria-label="Type DELETE to confirm account deletion"
                className="w-full h-12 rounded-2xl bg-[#1a1a24] border border-[#1f1f2e] px-4 text-white placeholder:text-[#9ca3af] outline-none focus:border-[#ef4444]"
                disabled={deletingAccount}
              />
              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={deletingAccount}
                  onClick={() => setConfirmDeleteOpen(false)}
                  className="flex-1 h-12 rounded-2xl bg-[#1a1a24] border border-[#1f1f2e] text-white font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    deletingAccount || deleteConfirmText.trim().toUpperCase() !== 'DELETE'
                  }
                  onClick={handleDeleteAccount}
                  className="flex-1 h-12 rounded-2xl bg-[#ef4444] text-white font-bold disabled:opacity-40"
                >
                  {deletingAccount ? 'Deleting…' : 'Delete Account'}
                </button>
              </div>
            </div>
          </BottomSheet>
        </>
      )}
    </div>
  );
}

function SettingsSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-[#13131a] border border-[#1f1f2e] rounded-2xl overflow-hidden">
      <p className="text-xs font-bold text-[#9ca3af] uppercase tracking-wider px-4 pt-4 pb-2">
        {title}
      </p>
      <div className="px-4 pb-2 divide-y divide-[#1f1f2e]">{children}</div>
    </div>
  );
}

function SettingsRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-3">
      <span className="text-[#9ca3af] text-sm">{label}</span>
      <span className="text-white font-semibold text-sm">{value}</span>
    </div>
  );
}

function ActionRow({
  icon,
  label,
  onClick,
  danger,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center justify-between py-3 active:opacity-70 transition-opacity"
    >
      <div className="flex items-center gap-3">
        <span className={danger ? 'text-[#ef4444]' : 'text-[#9ca3af]'}>{icon}</span>
        <span className={`font-medium ${danger ? 'text-[#ef4444]' : 'text-white'}`}>{label}</span>
      </div>
      <ChevronRight className="w-4 h-4 text-[#4b5563]" />
    </button>
  );
}
