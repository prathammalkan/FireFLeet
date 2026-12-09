'use client';

import { useCallback, useEffect, useMemo } from 'react';
import { getSupabaseBrowserClient } from '@/lib/supabase';
import { DEFAULT_CATEGORIES, useStore, type Category } from '@/lib/store';
import { useAuth } from './useAuth';
import { generateId, sortCategoriesByUsage } from '@/lib/utils';
import { readGuestVault, writeGuestVault } from '@/lib/localVault';
import { enqueueOfflineOp } from '@/lib/syncQueue';
import { assertMutationAllowed } from '@/lib/rateLimit';

const supabase = getSupabaseBrowserClient();

export function useCategories() {
  const { user, isGuest } = useAuth();
  const categories = useStore((s) => s.categories);
  const transactions = useStore((s) => s.transactions);
  const setCategories = useStore((s) => s.setCategories);

  const sortedCategories = useMemo(
    () => sortCategoriesByUsage(categories, transactions),
    [categories, transactions]
  );

  const fetchCategories = useCallback(async () => {
    if (isGuest) {
      const guest = await readGuestVault();
      setCategories(guest.categories);
      return;
    }
    if (!user) return;
    const uid = user.id;

    try {
      const { data, error } = await supabase
        .from('categories')
        .select('id, name, emoji, color, slug, usage_count, last_used_at, is_archived')
        .eq('user_id', uid)
        .eq('is_archived', false);

      if (error || !data) return;
      if (useStore.getState().currentUser?.id !== uid) return;

      const customMapped: Category[] = (data as Record<string, unknown>[]).map(
        (row: Record<string, unknown>) => ({
          id: String(row.slug || row.id),
          name: String(row.name),
          emoji: String(row.emoji || '🏷️'),
          color: String(row.color || '#f97316'),
          slug: row.slug ? String(row.slug) : String(row.id),
          usageCount: Number(row.usage_count ?? 0),
          lastUsedAt: row.last_used_at ? String(row.last_used_at) : null,
          isCustom: true,
          isArchived: Boolean(row.is_archived),
        })
      );

      // Merge default categories with custom ones cleanly
      const map = new Map<string, Category>();
      for (const c of DEFAULT_CATEGORIES) map.set(c.id, c);
      for (const c of customMapped) map.set(c.id, c);
      setCategories(Array.from(map.values()));
    } catch {
      // fallback gracefully to defaults
    }
  }, [isGuest, user, setCategories]);

  useEffect(() => {
    if (user || isGuest) {
      void fetchCategories();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, isGuest]);

  const createCategory = useCallback(
    async ({ name, emoji, color }: { name: string; emoji: string; color: string }) => {
      const cleanName = name.trim().slice(0, 30);
      if (!cleanName) throw new Error('Tag name is required');
      const slug =
        cleanName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || `tag-${Date.now().toString(36)}`;
      const validHex = /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#f97316';
      const safeEmoji = (emoji || '🏷️').slice(0, 8);

      const newCat: Category = {
        id: slug,
        slug,
        name: cleanName,
        emoji: safeEmoji,
        color: validHex,
        usageCount: 1,
        lastUsedAt: new Date().toISOString(),
        isCustom: true,
        isArchived: false,
      };

      const prev = useStore.getState().categories;
      const merged = [newCat, ...prev.filter((c) => c.id !== newCat.id)];
      setCategories(merged);

      if (isGuest) {
        const guest = await readGuestVault();
        await writeGuestVault({ ...guest, categories: merged });
        return newCat;
      }

      if (!user) return newCat;
      assertMutationAllowed(`cat-write:${user.id}`);
      const dbId = generateId();

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await enqueueOfflineOp({
          id: generateId(),
          userId: user.id,
          kind: 'upsert_category',
          category: { ...newCat, id: dbId },
          queuedAt: Date.now(),
        });
        return newCat;
      }

      await supabase.from('categories').upsert({
        id: dbId,
        user_id: user.id,
        name: cleanName,
        emoji: safeEmoji,
        color: validHex,
        slug,
        usage_count: 1,
        last_used_at: newCat.lastUsedAt,
        is_archived: false,
      });

      return newCat;
    },
    [isGuest, user, setCategories]
  );

  const getCategoryMeta = useCallback(
    (id: string): Category => {
      return (
        categories.find((c) => c.id === id || c.slug === id) ??
        DEFAULT_CATEGORIES.find((c) => c.id === id) ??
        DEFAULT_CATEGORIES[DEFAULT_CATEGORIES.length - 1]
      );
    },
    [categories]
  );

  return {
    categories,
    sortedCategories,
    fetchCategories,
    createCategory,
    getCategoryMeta,
  };
}
