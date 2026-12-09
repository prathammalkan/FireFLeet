'use client';

import { memo } from 'react';
import { Plus } from 'lucide-react';
import { DEFAULT_CATEGORIES, useStore, type Category } from '@/lib/store';
import { cn, sortCategoriesByUsage } from '@/lib/utils';

export const CATEGORIES = DEFAULT_CATEGORIES;

export type CategoryId = (typeof DEFAULT_CATEGORIES)[number]['id'];

interface CategoryPickerProps {
  selected: string;
  onSelect: (id: string) => void;
  onCreateTag?: () => void;
  compact?: boolean;
}

export const CategoryPicker = memo(function CategoryPicker({
  selected,
  onSelect,
  onCreateTag,
  compact = false,
}: CategoryPickerProps) {
  const categories = useStore((s) => s.categories);
  const transactions = useStore((s) => s.transactions);
  const sorted = sortCategoriesByUsage(categories, transactions);

  return (
    <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
      {sorted.map((cat) => {
        const isSelected = selected === cat.id || selected === cat.slug;
        return (
          <button
            key={cat.id}
            type="button"
            onClick={() => onSelect(cat.id)}
            aria-pressed={isSelected}
            className="flex flex-col items-center gap-1 shrink-0 active:scale-90 transition-transform duration-100"
          >
            <div
              className={cn(
                'relative rounded-2xl flex items-center justify-center transition-all duration-150',
                compact ? 'w-11 h-11 text-xl' : 'w-14 h-14 text-2xl',
                !isSelected && 'bg-[#1a1a24] border border-[#1f1f2e]'
              )}
              style={
                isSelected
                  ? {
                      background: `${cat.color}22`,
                      border: `2px solid ${cat.color}`,
                      boxShadow: `0 2px 12px ${cat.color}30`,
                    }
                  : {}
              }
            >
              {cat.emoji}
              {isSelected && (
                <div
                  className="absolute -top-1 -right-1 w-4 h-4 rounded-full flex items-center justify-center"
                  style={{ background: cat.color }}
                >
                  <span className="text-[8px] text-white font-bold">✓</span>
                </div>
              )}
            </div>
            <span
              className={cn(
                'text-[11px] font-medium transition-colors duration-150 max-w-[64px] truncate',
                isSelected ? 'text-white' : 'text-[#9ca3af]'
              )}
            >
              {cat.name}
            </span>
          </button>
        );
      })}

      {onCreateTag && (
        <button
          type="button"
          onClick={onCreateTag}
          aria-label="Create custom tag"
          className="flex flex-col items-center gap-1 shrink-0 active:scale-90 transition-transform duration-100"
        >
          <div
            className={cn(
              'rounded-2xl flex items-center justify-center bg-[#1a1a24] border border-dashed border-[#3b3b52] text-[#9ca3af]',
              compact ? 'w-11 h-11' : 'w-14 h-14'
            )}
          >
            <Plus className="w-5 h-5" />
          </div>
          <span className="text-[11px] font-medium text-[#9ca3af]">New Tag</span>
        </button>
      )}
    </div>
  );
});

export function getCategoryById(id: string, customCategories?: Category[]): Category {
  const list = customCategories ?? useStore.getState().categories;
  return (
    list.find((c) => c.id === id || c.slug === id) ??
    DEFAULT_CATEGORIES.find((c) => c.id === id) ??
    DEFAULT_CATEGORIES[DEFAULT_CATEGORIES.length - 1]
  );
}
