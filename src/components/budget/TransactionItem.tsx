'use client';

import { memo, useCallback, useRef } from 'react';
import { getCategoryById } from './CategoryPicker';
import { formatCurrency, formatTime } from '@/lib/utils';
import { useStore, type Transaction, type Currency } from '@/lib/store';
import { Trash2 } from 'lucide-react';

interface TransactionItemProps {
  transaction: Transaction;
  currency: Currency;
  onDelete: (id: string) => void;
  onEdit?: (transaction: Transaction) => void;
}

const SWIPE_THRESHOLD = 80;
const MAX_SWIPE = -130;

export const TransactionItem = memo(function TransactionItem({
  transaction,
  currency,
  onDelete,
  onEdit,
}: TransactionItemProps) {
  const categories = useStore((s) => s.categories);
  const hideBalances = useStore((s) => s.hideBalances);
  const cat = getCategoryById(transaction.category, categories);
  const isRefund = transaction.entryType === 'refund';

  const cardRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const startXRef = useRef<number | null>(null);
  const startYRef = useRef<number | null>(null);
  const isHorizontalRef = useRef<boolean | null>(null);
  const swipeXRef = useRef(0);
  const hasVibratedRef = useRef(false);
  const didSwipeRef = useRef(false);

  const applyTransform = useCallback((x: number, animate: boolean) => {
    const card = cardRef.current;
    const bg = bgRef.current;
    if (card) {
      card.style.transition = animate
        ? 'transform 0.24s cubic-bezier(0.25, 0.46, 0.45, 0.94)'
        : 'none';
      card.style.transform = x === 0 ? 'translate3d(0, 0, 0)' : `translate3d(${x}px, 0, 0)`;
    }
    if (bg) {
      bg.style.background = x < -SWIPE_THRESHOLD ? '#ef444435' : '#ef444415';
    }
  }, []);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    startXRef.current = e.touches[0].clientX;
    startYRef.current = e.touches[0].clientY;
    isHorizontalRef.current = null;
    swipeXRef.current = 0;
    hasVibratedRef.current = false;
    didSwipeRef.current = false;
  }, []);

  const handleTouchMove = useCallback(
    (e: React.TouchEvent) => {
      if (startXRef.current === null || startYRef.current === null) return;
      const dx = e.touches[0].clientX - startXRef.current;
      const dy = e.touches[0].clientY - startYRef.current;

      if (isHorizontalRef.current === null) {
        if (Math.hypot(dx, dy) < 8) return;
        isHorizontalRef.current = Math.abs(dx) > Math.abs(dy);
      }

      if (!isHorizontalRef.current) return;
      didSwipeRef.current = true;

      if (dx < 0) {
        const clamped = Math.max(dx, MAX_SWIPE);
        swipeXRef.current = clamped;
        applyTransform(clamped, false);

        if (clamped < -SWIPE_THRESHOLD && !hasVibratedRef.current) {
          hasVibratedRef.current = true;
          navigator?.vibrate?.(10);
        } else if (clamped >= -SWIPE_THRESHOLD && hasVibratedRef.current) {
          hasVibratedRef.current = false;
        }
      } else if (swipeXRef.current !== 0) {
        swipeXRef.current = 0;
        applyTransform(0, false);
      }
    },
    [applyTransform]
  );

  const handleTouchEnd = useCallback(() => {
    if (swipeXRef.current < -SWIPE_THRESHOLD) {
      navigator?.vibrate?.(15);
      onDelete(transaction.id);
    } else if (swipeXRef.current !== 0) {
      applyTransform(0, true);
    }
    startXRef.current = null;
    startYRef.current = null;
    isHorizontalRef.current = null;
    swipeXRef.current = 0;
    hasVibratedRef.current = false;
  }, [onDelete, transaction.id, applyTransform]);

  return (
    <div
      className="transaction-item relative overflow-hidden rounded-2xl select-none"
      style={{ touchAction: 'pan-y' }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      <div
        ref={bgRef}
        className="absolute inset-0 flex items-center justify-end pr-5 rounded-2xl transition-colors duration-150"
        style={{ background: '#ef444415' }}
        aria-hidden="true"
      >
        <Trash2 className="w-5 h-5 text-[#ef4444]" />
      </div>

      <div
        ref={cardRef}
        onClick={() => {
          if (didSwipeRef.current) {
            didSwipeRef.current = false;
            return;
          }
          onEdit?.(transaction);
        }}
        role={onEdit ? 'button' : undefined}
        tabIndex={onEdit ? 0 : undefined}
        onKeyDown={(e) => {
          if (onEdit && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onEdit(transaction);
          }
        }}
        className={`flex items-center gap-3 p-3.5 bg-[#13131a] border border-[#1f1f2e] rounded-2xl ${
          onEdit ? 'cursor-pointer active:bg-[#1a1a24] transition-colors' : ''
        }`}
      >
        <div
          className="w-11 h-11 rounded-xl flex items-center justify-center text-xl shrink-0"
          style={{ background: `${cat.color}20`, border: `1px solid ${cat.color}30` }}
        >
          {cat.emoji}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <p className="font-semibold text-white text-sm truncate">
              {transaction.comment || cat.name}
            </p>
            {isRefund && (
              <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-[#22c55e]/15 text-[#22c55e] text-[10px] font-bold">
                Refund
              </span>
            )}
          </div>
          <p className="text-[11px] text-[#9ca3af] mt-0.5">
            {cat.name} · {formatTime(transaction.created_at)}
            {onEdit ? ' · Tap to edit' : ''}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <p
            className={`font-bold ${isRefund ? 'text-[#22c55e]' : 'text-white'} ${
              hideBalances ? 'ff-masked' : ''
            }`}
          >
            {isRefund ? '+' : '-'}
            {formatCurrency(transaction.amount, currency)}
          </p>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigator?.vibrate?.(10);
              onDelete(transaction.id);
            }}
            className="w-9 h-9 rounded-xl bg-[#ef4444]/10 border border-[#ef4444]/20 flex items-center justify-center active:bg-[#ef4444]/25 transition-colors"
            aria-label="Delete expense"
          >
            <Trash2 className="w-4 h-4 text-[#ef4444]" />
          </button>
        </div>
      </div>
    </div>
  );
});
