'use client';

import { useState, useCallback, useEffect, useRef, memo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Delete, CheckCircle, AlertCircle } from 'lucide-react';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { CategoryPicker, getCategoryById } from './CategoryPicker';
import { CustomTagSheet } from './CustomTagSheet';
import { useTransactions } from '@/hooks/useTransactions';
import { useStore, type TransactionEntryType } from '@/lib/store';
import { RateLimitError } from '@/lib/rateLimit';
import { appendCalculatorKey, evaluateMoneyExpression } from '@/lib/calculator';
import {
  cn,
  formatNumberForCurrency,
  getCurrencyMinorFactor,
  getCurrencySymbol,
} from '@/lib/utils';

const CALC_KEYS = [
  '7', '8', '9', '÷',
  '4', '5', '6', '×',
  '1', '2', '3', '-',
  '.', '0', '⌫', '+',
];

interface AddExpenseSheetProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AddExpenseSheet = memo(function AddExpenseSheet({
  isOpen,
  onClose,
}: AddExpenseSheetProps) {
  const [display, setDisplay] = useState('0');
  const [showSuccess, setShowSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState('food');
  const [comment, setComment] = useState('');
  const [entryType, setEntryType] = useState<TransactionEntryType>('expense');
  const [showNewTag, setShowNewTag] = useState(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { addTransaction } = useTransactions();
  const budget = useStore((s) => s.budget);
  const categories = useStore((s) => s.categories);

  const handleClose = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setDisplay('0');
    setComment('');
    setSelectedCategory('food');
    setEntryType('expense');
    setError(null);
    setShowSuccess(false);
    setIsSubmitting(false);
    onClose();
  }, [onClose]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  const handleKey = useCallback((key: string) => {
    navigator?.vibrate?.(8);
    setError(null);
    setDisplay((prev) => appendCalculatorKey(prev, key));
  }, []);

  const currency = budget?.currency ?? 'INR';
  const symbol = getCurrencySymbol(currency);
  const minorFactor = getCurrencyMinorFactor(currency);
  const evalRes = evaluateMoneyExpression(display, minorFactor);
  const amount = evalRes.valid ? evalRes.amount : 0;
  const cat = getCategoryById(selectedCategory, categories);

  const handleSubmit = useCallback(async () => {
    if (!evalRes.valid || amount <= 0 || !budget || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    try {
      await addTransaction({
        amount,
        category: selectedCategory,
        comment: comment.trim() || null,
        entryType,
      });
      setShowSuccess(true);
      closeTimerRef.current = setTimeout(handleClose, 350);
    } catch (err: unknown) {
      if (err instanceof RateLimitError) {
        setError(err.message);
      } else {
        setError('Could not save. Please try again.');
      }
      setIsSubmitting(false);
    }
  }, [evalRes.valid, amount, budget, isSubmitting, addTransaction, selectedCategory, comment, entryType, handleClose]);

  useEffect(() => {
    if (!isOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (/^[0-9.+\-*/]$/.test(e.key)) {
        e.preventDefault();
        handleKey(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleKey('⌫');
      } else if (e.key === 'Enter' && amount > 0 && !isSubmitting) {
        e.preventDefault();
        void handleSubmit();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleKey, handleSubmit, amount, isSubmitting]);

  const budgetPct =
    budget && amount > 0 ? Math.min(100, (amount / budget.amount) * 100) : 0;
  const formattedAmount = amount > 0 ? formatNumberForCurrency(amount, currency) : '0';

  return (
    <>
      <BottomSheet isOpen={isOpen} onClose={handleClose} title={entryType === 'refund' ? 'Add Refund' : 'Add Expense'}>
        <div className="px-5 pb-4 flex flex-col gap-3.5">
          {/* Expense vs Refund */}
          <div className="grid grid-cols-2 gap-2 bg-[#1a1a24] p-1 rounded-2xl border border-[#1f1f2e] mt-2">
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
                {t === 'expense' ? 'Expense (-)' : 'Refund (+)'}
              </button>
            ))}
          </div>

          {/* Amount display */}
          <div className="text-center">
            {evalRes.hasOperator && (
              <p className="text-xs text-[#9ca3af] font-mono mb-0.5">{display}</p>
            )}
            <div className={`text-5xl font-black tracking-tight ${entryType === 'refund' ? 'text-[#22c55e]' : 'text-white'}`}>
              {entryType === 'refund' ? '+' : ''}
              {symbol}
              {formattedAmount}
            </div>
            {amount > 0 && budget && entryType === 'expense' && (
              <p className="text-sm text-[#9ca3af] mt-1">
                {budgetPct.toFixed(1)}% of budget
                {budgetPct > 50 ? ' ⚠️' : ''}
              </p>
            )}
          </div>

          {/* Category picker */}
          <div>
            <p className="text-[10px] font-bold text-[#9ca3af] uppercase tracking-widest mb-2">
              Tag
            </p>
            <CategoryPicker
              selected={selectedCategory}
              onSelect={setSelectedCategory}
              onCreateTag={() => setShowNewTag(true)}
              compact
            />
          </div>

          <input
            type="text"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={`${cat.emoji} Add a note…`}
            maxLength={80}
            className="w-full bg-[#1a1a24] border border-[#1f1f2e] rounded-2xl px-4 py-3 text-white placeholder:text-[#4b5563] outline-none focus:border-[#f97316]"
            style={{ fontSize: 16 }}
          />

          {/* Arithmetic Keypad */}
          <div className="grid grid-cols-4 gap-2">
            {CALC_KEYS.map((key) => {
              const isOp = ['÷', '×', '-', '+'].includes(key);
              return (
                <button
                  type="button"
                  key={key}
                  onClick={() => handleKey(key)}
                  aria-label={key === '⌫' ? 'Backspace' : key}
                  className={cn(
                    'h-12 rounded-2xl text-xl font-semibold select-none numpad-key border flex items-center justify-center',
                    isOp
                      ? 'bg-[#f97316]/12 border-[#f97316]/30 text-[#f97316]'
                      : key === '⌫'
                      ? 'bg-[#1a1a24] border-[#1f1f2e] text-[#f97316]'
                      : 'bg-[#1a1a24] border-[#1f1f2e] text-white'
                  )}
                >
                  {key === '⌫' ? <Delete className="w-5 h-5" /> : key}
                </button>
              );
            })}
          </div>

          {(error || (!evalRes.valid && evalRes.error)) && (
            <div className="flex items-center gap-2 text-[#ef4444] text-sm bg-[#ef4444]/10 border border-[#ef4444]/20 rounded-xl px-3 py-2.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error ?? evalRes.error}
            </div>
          )}

          <AnimatePresence mode="wait">
            {showSuccess ? (
              <motion.div
                key="ok"
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="h-14 rounded-2xl bg-[#22c55e]/15 border border-[#22c55e]/30 flex items-center justify-center gap-2 text-[#22c55e] font-bold"
              >
                <CheckCircle className="w-5 h-5" />
                Saved!
              </motion.div>
            ) : (
              <button
                type="button"
                key="submit"
                onClick={handleSubmit}
                disabled={!evalRes.valid || amount <= 0 || isSubmitting}
                className={cn(
                  'h-14 rounded-2xl font-bold text-lg w-full text-white flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed',
                  entryType === 'refund'
                    ? 'bg-gradient-to-r from-[#22c55e] to-[#16a34a]'
                    : 'bg-gradient-to-r from-[#f97316] to-[#ea580c]'
                )}
              >
                {isSubmitting ? (
                  <div className="w-5 h-5 rounded-full border-2 border-white border-t-transparent animate-spin-slow" />
                ) : (
                  `${entryType === 'refund' ? 'Credit' : 'Add'} ${symbol}${formattedAmount}`
                )}
              </button>
            )}
          </AnimatePresence>
        </div>
      </BottomSheet>

      <CustomTagSheet
        isOpen={showNewTag}
        onClose={() => setShowNewTag(false)}
        onCreated={(id) => setSelectedCategory(id)}
      />
    </>
  );
});
