'use client';

import { useState, useCallback, useEffect } from 'react';
import Link from 'next/link';
import {
  Delete,
  Check,
  Sliders,
  Plus,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  RotateCcw,
} from 'lucide-react';
import { CategoryPicker, getCategoryById } from './CategoryPicker';
import { CustomTagSheet } from './CustomTagSheet';
import { TransactionItem } from './TransactionItem';
import { useTransactions } from '@/hooks/useTransactions';
import { useStore, type Transaction, type TransactionEntryType } from '@/lib/store';
import { appendCalculatorKey, evaluateMoneyExpression } from '@/lib/calculator';
import {
  calculateDailyPace,
  cn,
  formatCurrency,
  formatNumberForCurrency,
  getBudgetColor,
  getCurrencyMinorFactor,
  getCurrencySymbol,
  getDaysLeft,
  getRemainingAmount,
  getSpentPercentage,
  groupTransactionsByDate,
} from '@/lib/utils';

const KEYPAD = [
  '7', '8', '9', '÷',
  '4', '5', '6', '×',
  '1', '2', '3', '-',
  '.', '0', '⌫', '+',
];

interface CalculatorHomeProps {
  onOpenTopUp: () => void;
  onOpenLifecycle: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (id: string) => void;
}

export function CalculatorHome({
  onOpenTopUp,
  onOpenLifecycle,
  onEditTransaction,
  onDeleteTransaction,
}: CalculatorHomeProps) {
  const budget = useStore((s) => s.budget);
  const transactions = useStore((s) => s.transactions);
  const quickPresets = useStore((s) => s.quickPresets);
  const hideBalances = useStore((s) => s.hideBalances);
  const setHideBalances = useStore((s) => s.setHideBalances);
  const categories = useStore((s) => s.categories);
  const { addTransaction } = useTransactions();

  const [expr, setExpr] = useState('0');
  const [selectedCategory, setSelectedCategory] = useState('food');
  const [comment, setComment] = useState('');
  const [entryType, setEntryType] = useState<TransactionEntryType>('expense');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [showNewTag, setShowNewTag] = useState(false);

  const currency = budget?.currency ?? 'INR';
  const symbol = getCurrencySymbol(currency);
  const minorFactor = getCurrencyMinorFactor(currency);
  const evalRes = evaluateMoneyExpression(expr, minorFactor);

  const handleKey = useCallback((key: string) => {
    navigator?.vibrate?.(7);
    setFeedback(null);
    setExpr((prev) => appendCalculatorKey(prev, key));
  }, []);

  const handleCommit = useCallback(async () => {
    if (!budget || isSubmitting) return;
    if (!evalRes.valid || evalRes.amount <= 0) {
      setFeedback({ type: 'err', text: evalRes.error ?? 'Enter an amount above 0' });
      return;
    }

    setIsSubmitting(true);
    setFeedback(null);
    try {
      await addTransaction({
        amount: evalRes.amount,
        category: selectedCategory,
        comment: comment.trim() || null,
        entryType,
      });
      setExpr('0');
      setComment('');
      setEntryType('expense');
      setFeedback({
        type: 'ok',
        text:
          entryType === 'refund'
            ? `Refund +${formatCurrency(evalRes.amount, currency)} credited`
            : `Logged ${formatCurrency(evalRes.amount, currency)}`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not save entry',
      });
    } finally {
      setIsSubmitting(false);
    }
  }, [budget, isSubmitting, evalRes, addTransaction, selectedCategory, comment, entryType, currency]);

  const handlePresetTap = useCallback(
    async (preset: { amount: number; category: string; label: string }) => {
      if (!budget || isSubmitting) return;
      navigator?.vibrate?.(10);
      setIsSubmitting(true);
      setFeedback(null);
      try {
        await addTransaction({
          amount: preset.amount,
          category: preset.category,
          comment: preset.label,
          entryType: 'expense',
        });
        setFeedback({
          type: 'ok',
          text: `Quick logged ${preset.label} (${formatCurrency(preset.amount, currency)})`,
        });
      } catch (err: unknown) {
        setFeedback({
          type: 'err',
          text: err instanceof Error ? err.message : 'Preset save failed',
        });
      } finally {
        setIsSubmitting(false);
      }
    },
    [budget, isSubmitting, addTransaction, currency]
  );

  // Clear confirmation banner automatically
  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 2200);
    return () => clearTimeout(t);
  }, [feedback]);

  // Physical keyboard support for desktop & Android hardware keyboards
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (/^[0-9.+\-*/]$/.test(e.key)) {
        e.preventDefault();
        handleKey(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleKey('⌫');
      } else if (e.key === 'Escape') {
        setExpr('0');
      } else if (e.key === 'Enter' && evalRes.valid && evalRes.amount > 0) {
        e.preventDefault();
        void handleCommit();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleKey, handleCommit, evalRes.valid, evalRes.amount]);

  if (!budget) return null;

  const remainingTotal = getRemainingAmount(budget, transactions);
  const spentPct = getSpentPercentage(budget, transactions);
  const barColor = getBudgetColor(spentPct);
  const daysLeft = getDaysLeft(budget.endDate);
  const pace = calculateDailyPace(budget, transactions);
  const liveAfterAmount =
    evalRes.valid && evalRes.amount > 0
      ? entryType === 'refund'
        ? pace.todayRemaining + evalRes.amount
        : pace.todayRemaining - evalRes.amount
      : pace.todayRemaining;
  const isOverAfter = liveAfterAmount < 0;

  const recentGroups = groupTransactionsByDate(transactions).slice(0, 2);
  const activeCat = getCategoryById(selectedCategory, categories);

  return (
    <div className="px-4 pt-3 pb-4 flex flex-col gap-3">
      {/* Buckwheat-Style Daily Safe Hero Card */}
      <div className="bg-[#13131a] border border-[#1f1f2e] rounded-3xl p-4">
        <div className="flex items-center justify-between gap-2 mb-1">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-widest text-[#9ca3af]">
              Safe Today
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#1a1a24] border border-[#1f1f2e] text-[#9ca3af] font-semibold">
              {daysLeft === 0 ? 'Final day' : `${daysLeft}d left`}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setHideBalances(!hideBalances)}
              aria-label={hideBalances ? 'Show amounts' : 'Hide amounts'}
              className="w-7 h-7 rounded-lg bg-[#1a1a24] border border-[#1f1f2e] flex items-center justify-center text-[#9ca3af]"
            >
              {hideBalances ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={onOpenTopUp}
              className="px-2.5 h-7 rounded-lg bg-[#22c55e]/12 border border-[#22c55e]/30 text-[#22c55e] text-[11px] font-bold flex items-center gap-1"
            >
              <Plus className="w-3 h-3" />
              Top-up
            </button>
            <button
              type="button"
              onClick={onOpenLifecycle}
              aria-label="Manage or finish budget cycle"
              className="px-2.5 h-7 rounded-lg bg-[#1a1a24] border border-[#1f1f2e] text-white text-[11px] font-semibold flex items-center gap-1"
            >
              <Sliders className="w-3 h-3 text-[#f97316]" />
              Cycle
            </button>
          </div>
        </div>

        <div className="flex items-baseline justify-between gap-3">
          <p
            className={cn(
              'text-3xl font-black tracking-tight leading-none',
              pace.todayRemaining < 0 ? 'text-[#ef4444]' : 'text-white',
              hideBalances && 'ff-masked'
            )}
          >
            {pace.todayRemaining < 0
              ? `-${formatCurrency(Math.abs(pace.todayRemaining), currency)}`
              : formatCurrency(pace.todayRemaining, currency)}
          </p>
          <p className={cn('text-xs text-[#9ca3af] font-semibold', hideBalances && 'ff-masked')}>
            Pool: <span className="text-white">{formatCurrency(remainingTotal, currency)}</span>
          </p>
        </div>

        {/* Slim Pace Progress */}
        <div className="w-full h-1.5 bg-[#1a1a24] rounded-full overflow-hidden mt-3">
          <div
            className="h-full rounded-full transition-[width] duration-300"
            style={{ width: `${Math.min(100, spentPct)}%`, background: barColor }}
          />
        </div>
      </div>

      {/* 1-Tap Quick Presets */}
      {quickPresets.length > 0 && (
        <div className="flex gap-2 overflow-x-auto no-scrollbar">
          {quickPresets.map((p) => (
            <button
              key={p.id}
              type="button"
              disabled={isSubmitting}
              onClick={() => void handlePresetTap(p)}
              className="shrink-0 px-3 py-1.5 rounded-xl bg-[#13131a] border border-[#1f1f2e] text-xs font-semibold text-white flex items-center gap-1.5 active:scale-95 transition-transform"
            >
              <span>{p.emoji}</span>
              <span>{p.label}</span>
              <span className="text-[#f97316] font-bold">
                {symbol}
                {p.amount}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Calculator Readout Surface */}
      <div className="bg-[#13131a] border border-[#1f1f2e] rounded-3xl px-4 py-3.5 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <div className="inline-flex bg-[#1a1a24] p-0.5 rounded-xl border border-[#1f1f2e]">
            {(['expense', 'refund'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setEntryType(t)}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors',
                  entryType === t
                    ? t === 'refund'
                      ? 'bg-[#22c55e] text-white'
                      : 'bg-[#f97316] text-white'
                    : 'text-[#9ca3af]'
                )}
              >
                {t === 'expense' ? 'Spend' : 'Refund +'}
              </button>
            ))}
          </div>

          {expr !== '0' && (
            <button
              type="button"
              onClick={() => setExpr('0')}
              className="text-[11px] font-semibold text-[#9ca3af] flex items-center gap-1 active:opacity-70"
            >
              <RotateCcw className="w-3 h-3" />
              Clear
            </button>
          )}
        </div>

        <div className="text-right py-1">
          {evalRes.hasOperator && (
            <p className="text-xs font-mono text-[#9ca3af] truncate">{expr}</p>
          )}
          <p
            className={cn(
              'text-4xl font-black tracking-tight leading-none',
              entryType === 'refund' ? 'text-[#22c55e]' : 'text-white'
            )}
          >
            {entryType === 'refund' ? '+' : ''}
            {symbol}
            {evalRes.valid ? formatNumberForCurrency(evalRes.amount, currency) : 'Err'}
          </p>
          <p
            className={cn(
              'text-[11px] mt-1 font-medium',
              !evalRes.valid
                ? 'text-[#ef4444]'
                : evalRes.amount > 0
                ? isOverAfter
                  ? 'text-[#ef4444]'
                  : 'text-[#22c55e]'
                : 'text-[#6b7280]'
            )}
          >
            {!evalRes.valid
              ? evalRes.error
              : evalRes.amount > 0
              ? `After this: ${
                  isOverAfter
                    ? `Over by ${formatCurrency(Math.abs(liveAfterAmount), currency)}`
                    : `${formatCurrency(liveAfterAmount, currency)} left today`
                }`
              : `Daily allowance: ${formatCurrency(pace.dailyAllowance, currency)}/day`}
          </p>
        </div>

        {/* Smart Tag Strip (Most Used First) */}
        <CategoryPicker
          selected={selectedCategory}
          onSelect={setSelectedCategory}
          onCreateTag={() => setShowNewTag(true)}
          compact
        />

        {/* Optional Note */}
        <input
          type="text"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder={`${activeCat.emoji} Add note for ${activeCat.name}…`}
          maxLength={80}
          className="w-full h-10 bg-[#1a1a24] border border-[#1f1f2e] rounded-xl px-3.5 text-sm text-white placeholder:text-[#4b5563] outline-none focus:border-[#f97316]"
        />
      </div>

      {/* Feedback pill */}
      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={cn(
            'px-4 py-2 rounded-2xl text-xs font-bold text-center border',
            feedback.type === 'ok'
              ? 'bg-[#22c55e]/15 border-[#22c55e]/30 text-[#22c55e]'
              : 'bg-[#ef4444]/15 border-[#ef4444]/30 text-[#ef4444]'
          )}
        >
          {feedback.text}
        </div>
      )}

      {/* 4x4 Arithmetic Keypad + Instant Confirm */}
      <div className="grid grid-cols-4 gap-2">
        {KEYPAD.map((key) => {
          const isOp = ['÷', '×', '-', '+'].includes(key);
          return (
            <button
              key={key}
              type="button"
              onClick={() => handleKey(key)}
              aria-label={key === '⌫' ? 'Backspace' : key}
              className={cn(
                'h-12 rounded-2xl text-xl font-semibold flex items-center justify-center select-none numpad-key border',
                isOp
                  ? 'bg-[#f97316]/12 border-[#f97316]/30 text-[#f97316]'
                  : key === '⌫'
                  ? 'bg-[#13131a] border-[#1f1f2e] text-[#f97316]'
                  : 'bg-[#13131a] border-[#1f1f2e] text-white'
              )}
            >
              {key === '⌫' ? <Delete className="w-5 h-5" /> : key}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        disabled={!evalRes.valid || evalRes.amount <= 0 || isSubmitting}
        onClick={() => void handleCommit()}
        className={cn(
          'h-13 rounded-2xl font-bold text-base text-white flex items-center justify-center gap-2 transition-opacity disabled:opacity-40 active:opacity-85',
          entryType === 'refund'
            ? 'bg-gradient-to-r from-[#22c55e] to-[#16a34a]'
            : 'bg-gradient-to-r from-[#f97316] to-[#ea580c]'
        )}
      >
        <Check className="w-5 h-5" strokeWidth={2.5} />
        {isSubmitting
          ? 'Saving…'
          : entryType === 'refund'
          ? `Credit Refund ${evalRes.amount > 0 ? formatCurrency(evalRes.amount, currency) : ''}`
          : `Log ${evalRes.amount > 0 ? formatCurrency(evalRes.amount, currency) : 'Expense'}`}
      </button>

      {/* Expandable Recent History Drawer (Pull/Toggle) */}
      <div className="bg-[#13131a] border border-[#1f1f2e] rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setHistoryExpanded((v) => !v)}
          className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-[#9ca3af]"
        >
          <span>
            Recent Activity ({transactions.length} total · {formatCurrency(pace.todaySpent, currency)} today)
          </span>
          <span className="flex items-center gap-1 text-[#f97316]">
            {historyExpanded ? 'Hide' : 'Show'}
            {historyExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>

        {historyExpanded && (
          <div className="px-3 pb-3 flex flex-col gap-2 border-t border-[#1f1f2e] pt-3">
            {recentGroups.length === 0 ? (
              <p className="text-center text-xs text-[#9ca3af] py-3">
                No transactions logged in this cycle yet.
              </p>
            ) : (
              <>
                {recentGroups.map((group) => (
                  <div key={group.date} className="flex flex-col gap-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#9ca3af] px-1">
                      {group.label} · {formatCurrency(group.total, currency)}
                    </p>
                    {group.transactions.slice(0, 5).map((tx) => (
                      <TransactionItem
                        key={tx.id}
                        transaction={tx}
                        currency={currency}
                        onDelete={onDeleteTransaction}
                        onEdit={onEditTransaction}
                      />
                    ))}
                  </div>
                ))}
                <Link
                  href="/history"
                  className="text-center text-xs font-bold text-[#f97316] py-1.5"
                >
                  Open Full History →
                </Link>
              </>
            )}
          </div>
        )}
      </div>

      <CustomTagSheet
        isOpen={showNewTag}
        onClose={() => setShowNewTag(false)}
        onCreated={(id) => setSelectedCategory(id)}
      />
    </div>
  );
}
