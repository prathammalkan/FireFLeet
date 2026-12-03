'use client';

import { memo, useState } from 'react';
import { Plus } from 'lucide-react';
import { NumberCounter } from '@/components/animations/NumberCounter';
import { AddToBudgetSheet } from '@/components/budget/AddToBudgetSheet';
import { useStore } from '@/lib/store';
import {
  getSpentAmount,
  getRemainingAmount,
  getSpentPercentage,
  getBudgetColor,
  calculateDailyPace,
  getDaysLeft,
  formatCurrency,
  getCurrencySymbol,
} from '@/lib/utils';

export const BudgetDisplay = memo(function BudgetDisplay({
  onTopUp,
}: {
  onTopUp?: () => void;
}) {
  const budget = useStore((s) => s.budget);
  const transactions = useStore((s) => s.transactions);
  const [showTopUp, setShowTopUp] = useState(false);

  if (!budget) return null;

  const spent = getSpentAmount(transactions);
  const remaining = getRemainingAmount(budget, transactions);
  const percentage = getSpentPercentage(budget, transactions);
  const daysLeft = getDaysLeft(budget.endDate);
  const { dailyAllowance, todaySpent, todayRemaining } = calculateDailyPace(budget, transactions);
  const color = getBudgetColor(percentage);
  const symbol = getCurrencySymbol(budget.currency);
  const isLow = percentage >= 75;
  const hasFractionalRemaining = budget.currency !== 'JPY' && Math.abs(remaining % 1) > 0.001;
  const isOverToday = todayRemaining < 0;

  return (
    <div className="px-5 pt-5 pb-3">
      {/* Remaining hero */}
      <div className="text-center mb-4">
        <div className="flex items-center justify-center gap-2 mb-1">
          <p className="text-[#9ca3af] text-[11px] font-bold uppercase tracking-widest">Remaining</p>
          <button
            type="button"
            onClick={() => (onTopUp ? onTopUp() : setShowTopUp(true))}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#22c55e]/12 border border-[#22c55e]/25 text-[#22c55e] text-[10px] font-bold active:opacity-75 transition-opacity"
            aria-label="Top-up budget"
          >
            <Plus className="w-3 h-3" />
            Top-up
          </button>
        </div>

        <div className="flex items-baseline justify-center gap-1">
          <span className="text-2xl font-bold text-[#9ca3af]">{symbol}</span>
          <NumberCounter
            value={remaining}
            className="text-[56px] font-black text-white leading-none tracking-tight"
            decimals={hasFractionalRemaining ? 2 : 0}
            currency={budget.currency}
          />
        </div>

        <p className="text-sm mt-1 font-semibold" style={{ color }}>
          {formatCurrency(spent, budget.currency)} spent
          {isLow && (
            <span className="ml-2 text-xs font-bold text-[#eab308]">
              · {percentage.toFixed(0)}% used
            </span>
          )}
        </p>

        {/* Daily safe-to-spend pace pill */}
        <div className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#13131a] border border-[#1f1f2e] text-xs font-semibold">
          <span className="text-[#9ca3af]">Safe today:</span>
          <span className={isOverToday ? 'text-[#ef4444] font-bold' : 'text-[#22c55e] font-bold'}>
            {isOverToday
              ? `Over by ${formatCurrency(Math.abs(todayRemaining), budget.currency)}`
              : formatCurrency(todayRemaining, budget.currency)}
          </span>
        </div>
      </div>

      {/* Progress bar — CSS GPU-composited transition, zero JS spring loop */}
      <div className="w-full h-2.5 bg-[#1a1a24] rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-[width] duration-300 ease-out"
          style={{
            width: `${Math.min(100, percentage)}%`,
            background: `linear-gradient(90deg, ${color}80, ${color})`,
          }}
        />
      </div>

      {/* Stats row */}
      <div className="flex justify-between mt-3 bg-[#13131a] rounded-2xl border border-[#1f1f2e] px-2 py-3">
        <StatCard
          label="Daily budget"
          value={formatCurrency(dailyAllowance, budget.currency)}
          sub="per day"
        />
        <div className="w-px bg-[#1f1f2e]" />
        <StatCard
          label="Days left"
          value={daysLeft === 0 ? 'Last!' : String(daysLeft)}
          sub="remaining"
          warn={daysLeft <= 3}
        />
        <div className="w-px bg-[#1f1f2e]" />
        <StatCard
          label="Today"
          value={formatCurrency(todaySpent, budget.currency)}
          sub="spent"
          warn={isOverToday}
        />
      </div>

      {!onTopUp && (
        <AddToBudgetSheet isOpen={showTopUp} onClose={() => setShowTopUp(false)} />
      )}
    </div>
  );
});

function StatCard({
  label, value, sub, warn = false,
}: { label: string; value: string; sub: string; warn?: boolean }) {
  return (
    <div className="flex-1 text-center px-1">
      <p className="text-[9px] font-bold text-[#9ca3af] uppercase tracking-widest leading-none">{label}</p>
      <p className={`text-sm font-black mt-1 leading-none ${warn ? 'text-[#ef4444]' : 'text-white'}`}>
        {value}
      </p>
      <p className="text-[10px] text-[#4b5563] mt-0.5">{sub}</p>
    </div>
  );
}
