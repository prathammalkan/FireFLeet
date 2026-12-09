'use client';

import { useEffect } from 'react';
import { useStore } from '@/lib/store';

/**
 * Synchronizes the user's persisted theme preference (`dark` | `amoled` | `light`)
 * onto `document.documentElement[data-theme]` so CSS rules take effect immediately.
 */
export function ThemeSync() {
  const theme = useStore((s) => s.theme);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.style.colorScheme = theme === 'light' ? 'light' : 'dark';

    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) {
      meta.content = theme === 'light' ? '#f8fafc' : theme === 'amoled' ? '#000000' : '#f97316';
    }
  }, [theme]);

  return null;
}
