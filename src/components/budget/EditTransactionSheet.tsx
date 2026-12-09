'use client';

import { useState, useCallback } from 'react';
import { Delete, Trash2, AlertCircle } from 'lucide-react';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { CategoryPicker } from './CategoryPicker';
import { CustomTagSheet } from './CustomTagSheet';
import { useTransactions } from '@/hooks/useTransactions';
import { useStore, type Transaction, type TransactionEntryType } from '@/lib/store';
import { appendCalculatorKey, evaluateMoneyExpression } from '@/lib/calculator';
import {
  cn,
  formatNumberForCurrency,
  getCurrencyMinorFactor,
  getCurrencySymbol,
  localDateKey,
} from '@/lib/utils';

const CALC_KEYS = [
  '7', '8', '9', '÷',
  '4', '5', '6', '×',
  '1', '2', '3', '-',
  '.', '0', '⌫', '+',
];

interface EditTransactionSheetProps {
  transaction: Transaction | null;
  onClose: () => void;
  onDeleted?: (id: string) => void;
}

export function EditTransactionSheet({
  transaction,
  onClose,
  onDeleted,
}: EditTransactionSheetProps) {
  return (
    <BottomSheet isOpen={Boolean(transaction)} onClose={onClose} title="Edit Transaction">
      {transaction && (
        <EditTransactionForm
          key={`${transaction.id}-${transaction.amount}-${transaction.category}-${transaction.entryType ?? 'expense'}`}
          transaction={transaction}
          onClose={onClose}
          onDeleted={onDeleted}
        />
      )}
    </BottomSheet>
  );
}

function EditTransactionForm({
  transaction,
  onClose,
  onDeleted,
}: {
  transaction: Transaction;
  onClose: () => void;
  onDeleted?: (id: string) => void;
}) {
  const budget = useStore((s) => s.budget);
  const { editTransaction, deleteTransaction } = useTransactions();
  const [expr, setExpr] = useState(String(transaction.amount));
  const [category, setCategory] = useState(transaction.category);
  const [comment, setComment] = useState(transaction.comment ?? '');
  const [entryType, setEntryType] = useState<TransactionEntryType>(
    transaction.entryType ?? 'expense'
  );
  const [dateStr, setDateStr] = useState(localDateKey(transaction.created_at));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showNewTag, setShowNewTag] = useState(false);

  const currency = budget?.currency ?? 'INR';
  const symbol = getCurrencySymbol(currency);
  const minorFactor = getCurrencyMinorFactor(currency);
  const evalRes = evaluateMoneyExpression(expr, minorFactor);

  const handleKey = useCallback((key: string) => {
    navigator?.vibrate?.(6);
    setError(null);
    setExpr((prev) => appendCalculatorKey(prev, key));
  }, []);

  async function handleSave() {
    if (!evalRes.valid || evalRes.amount <= 0 || saving) return;
    setSaving(true);
    setError(null);
    try {
      const origTime = new Date(transaction.created_at);
      let nextIso = transaction.created_at;
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        const [y, m, d] = dateStr.split('-').map(Number);
        const dt = new Date(
          y,
          m - 1,
          d,
          isNaN(origTime.getTime()) ? 12 : origTime.getHours(),
          isNaN(origTime.getTime()) ? 0 : origTime.getMinutes(),
          0
        );
        nextIso = dt.toISOString();
      }
      await editTransaction(transaction.id, {
        amount: evalRes.amount,
        category,
        comment: comment.trim() || null,
        entryType,
        created_at: nextIso,
      });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update transaction');
      setSaving(false);
    }
  }

  return (
    <>
      <div className="px-5 py-3 flex flex-col gap-3.5">
        <div className="grid grid-cols-2 gap-2 bg-[#1a1a24] p-1 rounded-2xl border border-[#1f1f2e]">
          {(['expense', 'refund'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setEntryType(t)}
              className={cn(
                'py-2 rounded-xl text-xs font-bold transition-colors',
                entryType === t
                  ? t === 'refund'
                    ? 'bg-[#22c55e] text-white'
                    : 'bg-[#f97316] text-white'
                  : 'text-[#9ca3af]'
              )}
            >
              {t === 'expense' ? 'Expense (-)' : 'Refund / Credit (+)'}
            </button>
          ))}
        </div>

        <div className="text-center">
          {evalRes.hasOperator && (
            <p className="text-xs text-[#9ca3af] font-mono mb-0.5">{expr}</p>
          )}
          <p
            className={`text-4xl font-black tracking-tight ${
              entryType === 'refund' ? 'text-[#22c55e]' : 'text-white'
            }`}
          >
            {entryType === 'refund' ? '+' : ''}
            {symbol}
            {evalRes.valid ? formatNumberForCurrency(evalRes.amount, currency) : '—'}
          </p>
        </div>

        <CategoryPicker
          selected={category}
          onSelect={setCategory}
          onCreateTag={() => setShowNewTag(true)}
          compact
        />

        <div className="grid grid-cols-2 gap-2">
          <input
            type="text"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Note…"
            maxLength={80}
            className="bg-[#1a1a24] border border-[#1f1f2e] rounded-xl px-3 py-2.5 text-white text-sm placeholder:text-[#4b5563] outline-none focus:border-[#f97316]"
          />
          <input
            type="date"
            value={dateStr}
            onChange={(e) => setDateStr(e.target.value)}
            aria-label="Transaction date"
            className="bg-[#1a1a24] border border-[#1f1f2e] rounded-xl px-3 py-2.5 text-white text-sm outline-none focus:border-[#f97316]"
          />
        </div>

        <div className="grid grid-cols-4 gap-2">
          {CALC_KEYS.map((key) => {
            const isOp = ['÷', '×', '-', '+'].includes(key);
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleKey(key)}
                className={cn(
                  'h-12 rounded-xl text-lg font-semibold flex items-center justify-center numpad-key border',
                  isOp
                    ? 'bg-[#f97316]/12 border-[#f97316]/30 text-[#f97316]'
                    : key === '⌫'
                    ? 'bg-[#1a1a24] border-[#1f1f2e] text-[#f97316]'
                    : 'bg-[#1a1a24] border-[#1f1f2e] text-white'
                )}
              >
                {key === '⌫' ? <Delete className="w-4 h-4" /> : key}
              </button>
            );
          })}
        </div>

        {error && (
          <div className="flex items-center gap-2 text-[#ef4444] text-xs bg-[#ef4444]/10 border border-[#ef4444]/20 rounded-xl px-3 py-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => {
              const id = transaction.id;
              if (onDeleted) onDeleted(id);
              else deleteTransaction(id);
              onClose();
            }}
            className="w-12 h-12 rounded-2xl bg-[#ef4444]/12 border border-[#ef4444]/30 flex items-center justify-center text-[#ef4444] shrink-0"
            aria-label="Delete transaction"
          >
            <Trash2 className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!evalRes.valid || evalRes.amount <= 0 || saving}
            className="flex-1 h-12 rounded-2xl bg-gradient-to-r from-[#f97316] to-[#ea580c] text-white font-bold disabled:opacity-40"
          >
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>

      <CustomTagSheet
        isOpen={showNewTag}
        onClose={() => setShowNewTag(false)}
        onCreated={(id) => setCategory(id)}
      />
    </>
  );
}
