'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Flag, Calendar, Sliders, AlertCircle, CheckCircle2 } from 'lucide-react';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { useBudget } from '@/hooks/useBudget';
import { useStore, type Budget, type DistributionStrategy } from '@/lib/store';
import {
  cn,
  computeFinishBudgetSummary,
  formatCurrency,
  toDateInputValue,
} from '@/lib/utils';

export function BudgetLifecycleSheet({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const budget = useStore((s) => s.budget);

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Manage Budget Cycle">
      {isOpen && budget && (
        <BudgetLifecycleForm
          key={`${budget.id}-${budget.amount}-${budget.endDate}`}
          budget={budget}
          onClose={onClose}
        />
      )}
    </BottomSheet>
  );
}

function BudgetLifecycleForm({
  budget,
  onClose,
}: {
  budget: Budget;
  onClose: () => void;
}) {
  const router = useRouter();
  const transactions = useStore((s) => s.transactions);
  const { updateBudget, finishBudgetEarly } = useBudget();

  const [tab, setTab] = useState<'edit' | 'finish'>('edit');
  const [amountInput, setAmountInput] = useState(String(budget.amount));
  const [endDate, setEndDate] = useState(budget.endDate);
  const [strategy, setStrategy] = useState<DistributionStrategy>(
    budget.distributionStrategy ?? 'even'
  );
  const [autoAddRest, setAutoAddRest] = useState(budget.autoAddRest ?? true);
  const [carryOverRest, setCarryOverRest] = useState(budget.autoAddRest ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const summary = computeFinishBudgetSummary(budget, transactions);
  const todayStr = toDateInputValue();

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const parsed = Number(amountInput);
    if (!isFinite(parsed) || parsed <= 0 || parsed > 9_999_999) {
      setError('Enter a valid budget amount between 1 and 9,999,999.');
      return;
    }
    if (!endDate || endDate < budget.startDate) {
      setError('End date cannot be earlier than budget start date.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateBudget({
        amount: parsed,
        endDate,
        distributionStrategy: strategy,
        autoAddRest,
      });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update budget');
      setSaving(false);
    }
  }

  async function handleFinishCycle() {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const { recommendedCarryOverCents } = await finishBudgetEarly({ carryOverRest });
      onClose();
      const qs = recommendedCarryOverCents > 0 ? `?carryover=${recommendedCarryOverCents}` : '';
      router.push(`/setup${qs}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not close budget period');
      setSaving(false);
    }
  }

  return (
    <div className="px-5 py-4 flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 bg-[#1a1a24] p-1 rounded-2xl border border-[#1f1f2e]">
        <button
          type="button"
          onClick={() => {
            setTab('edit');
            setError(null);
          }}
          className={cn(
            'py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors',
            tab === 'edit' ? 'bg-[#f97316] text-white' : 'text-[#9ca3af]'
          )}
        >
          <Sliders className="w-3.5 h-3.5" />
          Adjust Cycle
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('finish');
            setError(null);
          }}
          className={cn(
            'py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors',
            tab === 'finish' ? 'bg-[#22c55e] text-white' : 'text-[#9ca3af]'
          )}
        >
          <Flag className="w-3.5 h-3.5" />
          Finish Early
        </button>
      </div>

      {tab === 'edit' ? (
        <form onSubmit={handleSaveEdit} className="flex flex-col gap-4">
          <p className="text-xs text-[#9ca3af]">
            Adjust your total budget or end date mid-cycle without wiping your logged transactions.
          </p>

          <div>
            <label
              htmlFor="edit-budget-amount"
              className="block text-[10px] font-bold text-[#9ca3af] uppercase tracking-widest mb-1.5"
            >
              Total Budget ({budget.currency})
            </label>
            <input
              id="edit-budget-amount"
              type="number"
              step="0.01"
              min="1"
              max="9999999"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="w-full h-12 bg-[#1a1a24] border border-[#1f1f2e] rounded-2xl px-4 text-white font-bold outline-none focus:border-[#f97316]"
            />
          </div>

          <div>
            <label
              htmlFor="edit-budget-enddate"
              className="block text-[10px] font-bold text-[#9ca3af] uppercase tracking-widest mb-1.5"
            >
              End Date
            </label>
            <div className="relative">
              <Calendar className="w-4 h-4 text-[#9ca3af] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="edit-budget-enddate"
                type="date"
                min={budget.startDate < todayStr ? budget.startDate : todayStr}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full h-12 bg-[#1a1a24] border border-[#1f1f2e] rounded-2xl pl-10 pr-4 text-white outline-none focus:border-[#f97316]"
              />
            </div>
          </div>

          <div>
            <p className="text-[10px] font-bold text-[#9ca3af] uppercase tracking-widest mb-2">
              Daily Rest &amp; Overspend Strategy
            </p>
            <div className="flex flex-col gap-2">
              {[
                {
                  id: 'even' as const,
                  title: 'Redistribute Evenly (Buckwheat Classic)',
                  desc: 'Spreads any surplus or overspend across all remaining days.',
                },
                {
                  id: 'carry_next_day' as const,
                  title: 'Strict Daily Target + Carry to Tomorrow',
                  desc: 'Saves today’s surplus directly for tomorrow; tightens tomorrow on overspend.',
                },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStrategy(opt.id)}
                  className={cn(
                    'p-3.5 rounded-2xl border text-left transition-colors',
                    strategy === opt.id
                      ? 'bg-[#f97316]/12 border-[#f97316]/45'
                      : 'bg-[#1a1a24] border-[#1f1f2e]'
                  )}
                >
                  <p className="text-sm font-bold text-white">{opt.title}</p>
                  <p className="text-xs text-[#9ca3af] mt-0.5">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between p-3.5 rounded-2xl bg-[#1a1a24] border border-[#1f1f2e] cursor-pointer">
            <div>
              <p className="text-sm font-semibold text-white">Auto-add leftover rest</p>
              <p className="text-xs text-[#9ca3af]">Carry unspent balance into the next budget</p>
            </div>
            <input
              type="checkbox"
              checked={autoAddRest}
              onChange={(e) => setAutoAddRest(e.target.checked)}
              className="w-5 h-5 accent-[#f97316]"
            />
          </label>

          {error && (
            <div className="flex items-center gap-2 text-[#ef4444] text-xs bg-[#ef4444]/10 border border-[#ef4444]/20 rounded-xl px-3 py-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="h-12 rounded-2xl bg-gradient-to-r from-[#f97316] to-[#ea580c] text-white font-bold disabled:opacity-40"
          >
            {saving ? 'Updating…' : 'Save Cycle Settings'}
          </button>
        </form>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="bg-[#1a1a24] border border-[#1f1f2e] rounded-2xl p-4 flex flex-col gap-2.5">
            <div className="flex items-center gap-2 text-[#22c55e] font-bold text-sm">
              <CheckCircle2 className="w-4 h-4" />
              End-of-Period Summary
            </div>
            <SummaryLine
              label="Effective Pool"
              value={formatCurrency(summary.effectivePool, budget.currency)}
            />
            <SummaryLine
              label="Gross Spent"
              value={formatCurrency(summary.grossSpent, budget.currency)}
            />
            {summary.refundTotal > 0 && (
              <SummaryLine
                label="Refunds Credited"
                value={`+${formatCurrency(summary.refundTotal, budget.currency)}`}
                positive
              />
            )}
            <SummaryLine
              label="Daily Average"
              value={formatCurrency(summary.dailyAverage, budget.currency)}
            />
            <div className="h-px bg-[#1f1f2e] my-0.5" />
            <SummaryLine
              label={summary.restAmount >= 0 ? 'Leftover Rest' : 'Over Budget'}
              value={formatCurrency(Math.abs(summary.restAmount), budget.currency)}
              positive={summary.restAmount >= 0}
              danger={summary.restAmount < 0}
            />
          </div>

          {summary.restCents > 0 && (
            <label className="flex items-center justify-between p-3.5 rounded-2xl bg-[#22c55e]/10 border border-[#22c55e]/25 cursor-pointer">
              <div>
                <p className="text-sm font-bold text-white">Carry rest to next budget</p>
                <p className="text-xs text-[#9ca3af]">
                  Add {formatCurrency(summary.restAmount, budget.currency)} automatically to your next cycle
                </p>
              </div>
              <input
                type="checkbox"
                checked={carryOverRest}
                onChange={(e) => setCarryOverRest(e.target.checked)}
                className="w-5 h-5 accent-[#22c55e]"
              />
            </label>
          )}

          {error && (
            <div className="flex items-center gap-2 text-[#ef4444] text-xs bg-[#ef4444]/10 border border-[#ef4444]/20 rounded-xl px-3 py-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleFinishCycle}
            disabled={saving}
            className="h-12 rounded-2xl bg-gradient-to-r from-[#22c55e] to-[#16a34a] text-white font-bold disabled:opacity-40"
          >
            {saving ? 'Closing Period…' : 'Finish Cycle & Start Next →'}
          </button>
        </div>
      )}
    </div>
  );
}

function SummaryLine({
  label,
  value,
  positive,
  danger,
}: {
  label: string;
  value: string;
  positive?: boolean;
  danger?: boolean;
}) {
  return (
    <div className="flex items-center justify-between text-xs">
      <span className="text-[#9ca3af]">{label}</span>
      <span
        className={cn(
          'font-bold',
          positive ? 'text-[#22c55e]' : danger ? 'text-[#ef4444]' : 'text-white'
        )}
      >
        {value}
      </span>
    </div>
  );
}
