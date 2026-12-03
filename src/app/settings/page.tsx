'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { LogOut, Download, RefreshCw, Moon, Sun, ChevronRight, User, TrendingUp, AlertTriangle, Trash2 } from 'lucide-react';
import { Navigation } from '@/components/ui/Navigation';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { clearFireFleetLocalStorage, useAuth } from '@/hooks/useAuth';
import { useBudget } from '@/hooks/useBudget';
import { useTransactions } from '@/hooks/useTransactions';
import { useStore } from '@/lib/store';
import { getSupabaseBrowserClient } from '@/lib/supabase';
import { clearAllCache, clearUserCache } from '@/lib/cache';
import { clearPendingDeleteTracking } from '@/lib/pendingDeletes';
import { assertMutationAllowed, RateLimitError, resetFetchState } from '@/lib/rateLimit';
import { escapeCsvCell, formatCurrency } from '@/lib/utils';
import { AddToBudgetSheet } from '@/components/budget/AddToBudgetSheet';

export default function SettingsPage() {
  const { user, loading: authLoading, signOut } = useAuth();
  useBudget();
  useTransactions();
  const budget = useStore((s) => s.budget);
  const transactions = useStore((s) => s.transactions);
  const theme = useStore((s) => s.theme);
  const setTheme = useStore((s) => s.setTheme);
  const reset = useStore((s) => s.reset);
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [statusMessage, setStatusMessage] = useState<{ type: 'error' | 'info'; text: string } | null>(null);
  const [showTopUp, setShowTopUp] = useState(false);
  const supabase = getSupabaseBrowserClient();

  // Layer 2 auth guard (proxy is Layer 1, RLS is Layer 3)
  useEffect(() => {
    if (authLoading) return;
    if (!user) router.replace('/auth?reauth=1');
  }, [user, authLoading, router]);

  async function handleSignOut() {
    setLoggingOut(true);
    await signOut();
    router.replace('/auth');
  }

  async function handleReset() {
    if (!user || resetting) return;
    setResetting(true);
    setStatusMessage(null);
    try {
      assertMutationAllowed(`budget-reset:${user.id}`);

      // Delete ALL user-owned rows: orphaned/active transactions, all budgets (including expired), and categories
      const { error: txErr } = await supabase
        .from('transactions')
        .delete()
        .eq('user_id', user.id);
      if (txErr) {
        setStatusMessage({ type: 'error', text: 'Failed to reset transactions. Please try again.' });
        setResetting(false);
        setConfirmResetOpen(false);
        return;
      }

      const { error: budgetErr } = await supabase
        .from('budgets')
        .delete()
        .eq('user_id', user.id);
      if (budgetErr) {
        setStatusMessage({ type: 'error', text: 'Failed to reset budgets. Please try again.' });
        setResetting(false);
        setConfirmResetOpen(false);
        return;
      }

      const { error: catErr } = await supabase
        .from('categories')
        .delete()
        .eq('user_id', user.id);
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
      const text = e instanceof RateLimitError ? e.message : 'Failed to reset data. Please try again.';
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
      const payload = (await res.json().catch(() => null)) as { deleted?: boolean; error?: string } | null;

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

  function handleExport() {
    if (transactions.length === 0) {
      setStatusMessage({ type: 'info', text: 'No transactions to export yet.' });
      return;
    }
    setStatusMessage(null);
    const rows = [
      ['Date', 'Category', 'Amount', 'Currency', 'Comment'],
      ...transactions.map((t) => [
        new Date(t.created_at).toISOString(),
        t.category,
        t.amount.toString(),
        budget?.currency ?? 'INR',
        t.comment ?? '',
      ]),
    ];
    const csv = rows
      .map((r) => r.map(escapeCsvCell).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `firefleet-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusMessage({ type: 'info', text: `Exported ${transactions.length} transactions.` });
  }

  return (
    <div className="page-root">
      {(authLoading || !user) && (
        <div className="px-5 pt-6 flex flex-col gap-4">
          <div className="skeleton w-24 h-7" />
          <div className="skeleton w-full h-20 rounded-3xl" />
        </div>
      )}
      {!authLoading && user && (<>
      <div className="px-5 pb-4" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 16px)' }}>
        <h1 className="text-xl font-black text-white">Settings</h1>
      </div>

      <div className="px-5 flex flex-col gap-4 pb-6">
        {/* Profile */}
        <div className="bg-[#13131a] border border-[#1f1f2e] rounded-3xl p-5 flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#f97316] to-[#ea580c] flex items-center justify-center shrink-0">
            <User className="w-7 h-7 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-bold text-white truncate">{user?.email?.split('@')[0]}</p>
            <p className="text-sm text-[#9ca3af] truncate">{user?.email}</p>
          </div>
        </div>

        {/* Budget info */}
        {budget && (
          <SettingsSection title="Budget">
            <SettingsRow label="Total budget" value={formatCurrency(budget.amount, budget.currency)} />
            <SettingsRow label="Currency" value={budget.currency} />
            <SettingsRow label="Period" value={budget.periodType.charAt(0).toUpperCase() + budget.periodType.slice(1)} />
            <SettingsRow label="Transactions" value={`${transactions.length}`} />
            <ActionRow
              icon={<TrendingUp className="w-4 h-4" />}
              label="Add to Budget"
              onClick={() => setShowTopUp(true)}
            />
          </SettingsSection>
        )}

        {/* Theme toggle */}
        <SettingsSection title="Appearance">
          <div className="flex items-center justify-between py-3">
            <div className="flex items-center gap-3">
              {theme === 'dark' ? <Moon className="w-4 h-4 text-[#9ca3af]" /> : <Sun className="w-4 h-4 text-[#9ca3af]" />}
              <span className="text-white font-medium">Dark mode</span>
            </div>
            <button
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="relative w-12 h-6 rounded-full transition-colors duration-200"
              style={{ background: theme === 'dark' ? '#f97316' : '#1f1f2e' }}
              aria-label="Toggle dark mode"
              aria-pressed={theme === 'dark'}
            >
              <div
                className="absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform duration-200"
                style={{ transform: theme === 'dark' ? 'translateX(26px)' : 'translateX(2px)' }}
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
            <button type="button" onClick={() => setStatusMessage(null)} className="text-xs font-bold text-white shrink-0">
              Dismiss
            </button>
          </div>
        )}

        {/* Data */}
        <SettingsSection title="Data">
          <ActionRow icon={<Download className="w-4 h-4" />} label="Export to CSV" onClick={handleExport} />
          <ActionRow
            icon={
              resetting
                ? <div className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin-slow" />
                : <RefreshCw className="w-4 h-4" />
            }
            label={resetting ? 'Resetting…' : 'Reset all data'}
            onClick={() => setConfirmResetOpen(true)}
            danger
          />
          <ActionRow
            icon={
              deletingAccount
                ? <div className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin-slow" />
                : <Trash2 className="w-4 h-4" />
            }
            label={deletingAccount ? 'Deleting account…' : 'Delete account permanently'}
            onClick={() => {
              setDeleteConfirmText('');
              setConfirmDeleteOpen(true);
            }}
            danger
          />
        </SettingsSection>

        {/* Legal */}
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

        {/* Sign out */}
        <button
          onClick={handleSignOut}
          disabled={loggingOut}
          className="w-full h-14 rounded-2xl bg-[#ef4444]/10 border border-[#ef4444]/20 text-[#ef4444] font-bold flex items-center justify-center gap-2 active:opacity-70 transition-opacity disabled:opacity-50"
        >
          <LogOut className="w-4 h-4" />
          {loggingOut ? 'Signing out…' : 'Sign Out'}
        </button>

        <p className="text-center text-[#9ca3af] text-xs pb-2">
          FireFleet v1.0.0 · Daily safe-to-spend engine in the NisFlow Finance ecosystem
        </p>
      </div>

      <Navigation />
      <AddToBudgetSheet isOpen={showTopUp} onClose={() => setShowTopUp(false)} />
      <BottomSheet
        isOpen={confirmResetOpen}
        onClose={() => !resetting && setConfirmResetOpen(false)}
        title="Reset all data?"
      >
        <div className="px-5 py-4 flex flex-col gap-4">
          <div className="flex items-start gap-3 bg-[#ef4444]/10 border border-[#ef4444]/20 rounded-2xl p-4">
            <AlertTriangle className="w-5 h-5 text-[#ef4444] shrink-0 mt-0.5" />
            <p className="text-sm text-[#9ca3af] leading-relaxed">
              This permanently deletes all your budgets (active and expired), all transactions, custom categories, and cached data on this device. This cannot be undone.
            </p>
          </div>
          <div className="flex gap-3">
            <button
              type="button"
              disabled={resetting}
              onClick={() => setConfirmResetOpen(false)}
              className="flex-1 h-12 rounded-2xl bg-[#1a1a24] border border-[#1f1f2e] text-white font-semibold active:opacity-80 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={resetting}
              onClick={handleReset}
              className="flex-1 h-12 rounded-2xl bg-[#ef4444] text-white font-bold active:opacity-80 disabled:opacity-50"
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
              This permanently deletes your FireFleet account, login credentials, all budgets, all transactions, and all local device cache. Type <strong className="text-white">DELETE</strong> to confirm.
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
              className="flex-1 h-12 rounded-2xl bg-[#1a1a24] border border-[#1f1f2e] text-white font-semibold active:opacity-80 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deletingAccount || deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
              onClick={handleDeleteAccount}
              className="flex-1 h-12 rounded-2xl bg-[#ef4444] text-white font-bold active:opacity-80 disabled:opacity-40"
            >
              {deletingAccount ? 'Deleting…' : 'Delete Account'}
            </button>
          </div>
        </div>
      </BottomSheet>
      </>)}
    </div>
  );
}

function SettingsSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-[#13131a] border border-[#1f1f2e] rounded-2xl overflow-hidden">
      <p className="text-xs font-bold text-[#9ca3af] uppercase tracking-wider px-4 pt-4 pb-2">{title}</p>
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
  icon, label, onClick, danger,
}: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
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
