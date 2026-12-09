'use client';

import { useEffect, useCallback, useSyncExternalStore } from 'react';
import { getSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase';
import { useStore, type AuthMode } from '@/lib/store';
import { clearPendingDeleteTracking, flushPendingDeletes } from '@/lib/pendingDeletes';
import { clearAllCache, clearUserCache } from '@/lib/cache';
import {
  clearUserOutbox,
  isGuestModeFlagged,
  readGuestVault,
  setGuestModeFlag,
} from '@/lib/localVault';
import { flushUserOutbox, migrateGuestVaultToCloud } from '@/lib/syncQueue';
import { assertOtpAllowed, resetFetchState } from '@/lib/rateLimit';
import { isValidEmail } from '@/lib/utils';
import type { Session, AuthChangeEvent, User } from '@supabase/supabase-js';

const supabase = getSupabaseBrowserClient();
const AUTH_BOOTSTRAP_TIMEOUT_MS = 3500;

interface AuthSnapshot {
  user: User | null;
  loading: boolean;
  authMode: AuthMode;
}

let authSnapshot: AuthSnapshot = {
  user: null,
  loading: true,
  authMode: 'uninitialized',
};
let authInitialized = false;
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const listener of listeners) listener();
}

export function clearFireFleetLocalStorage(): void {
  try {
    const keysToRemove: string[] = ['firefleet-storage'];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith('ff-')) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
    }
    document.cookie = 'ff-guest=; path=/; max-age=0; SameSite=Lax';
  } catch {
    // SSR / storage unavailable
  }
}

async function hydrateGuestStore() {
  const guest = await readGuestVault();
  const state = useStore.getState();
  if (state.currentUser) return;
  state.setAuthMode('guest');
  state.setBudget(guest.activeBudget);
  state.setPastBudgets(guest.pastBudgets);
  state.setTransactions(guest.transactions);
  state.setCategories(guest.categories);
  state.setQuickPresets(guest.quickPresets);
  state.setPendingSyncCount(0);
}

function applySharedSession(session: Session | null) {
  const u = session?.user ?? null;
  const prevId = authSnapshot.user?.id ?? null;
  const nextId = u?.id ?? null;

  if (prevId && prevId !== nextId) {
    clearPendingDeleteTracking();
    resetFetchState();
    useStore.getState().reset();
    void clearUserCache(prevId);
  }

  const guestActive = !u && isGuestModeFlagged();
  const mode: AuthMode = u ? 'authenticated' : guestActive ? 'guest' : 'uninitialized';

  authSnapshot = { user: u, loading: false, authMode: mode };
  const store = useStore.getState();
  store.setAuthMode(mode);
  store.setCurrentUser(
    u ? { id: u.id, email: u.email ?? '', name: u.user_metadata?.full_name } : null
  );

  if (u) {
    // Optionally migrate guest vault if the user explicitly started offline then signed in
    if (isGuestModeFlagged()) {
      void migrateGuestVaultToCloud(u.id).catch(() => undefined);
    }
    void flushUserOutbox(u.id);
  } else if (guestActive) {
    void hydrateGuestStore();
  }

  notifyListeners();
}

function ensureAuthInitialized() {
  if (authInitialized || typeof window === 'undefined') return;
  authInitialized = true;

  // Fast-path: if offline guest mode is active and device is offline, boot immediately
  if (isGuestModeFlagged() && typeof navigator !== 'undefined' && !navigator.onLine) {
    applySharedSession(null);
    return;
  }

  if (!isSupabaseConfigured()) {
    applySharedSession(null);
    return;
  }

  let settled = false;
  const timeout = setTimeout(() => {
    if (!settled) {
      settled = true;
      const guestActive = !authSnapshot.user && isGuestModeFlagged();
      const mode: AuthMode = authSnapshot.user
        ? 'authenticated'
        : guestActive
        ? 'guest'
        : 'uninitialized';
      authSnapshot = { ...authSnapshot, loading: false, authMode: mode };
      useStore.getState().setAuthMode(mode);
      if (guestActive) void hydrateGuestStore();
      notifyListeners();
    }
  }, AUTH_BOOTSTRAP_TIMEOUT_MS);

  void supabase.auth
    .getSession()
    .then(({ data }: { data: { session: Session | null } }) => {
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        applySharedSession(data.session);
      }
    })
    .catch(() => {
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        applySharedSession(null);
      }
    });

  supabase.auth.onAuthStateChange((_event: AuthChangeEvent, session: Session | null) => {
    settled = true;
    clearTimeout(timeout);
    applySharedSession(session);
  });
}

function subscribeAuth(listener: () => void) {
  ensureAuthInitialized();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getAuthSnapshot(): AuthSnapshot {
  return authSnapshot;
}

const SERVER_AUTH_SNAPSHOT: AuthSnapshot = {
  user: null,
  loading: true,
  authMode: 'uninitialized',
};
function getServerAuthSnapshot(): AuthSnapshot {
  return SERVER_AUTH_SNAPSHOT;
}

export function useAuth() {
  const { user, loading, authMode } = useSyncExternalStore(
    subscribeAuth,
    getAuthSnapshot,
    getServerAuthSnapshot
  );
  const reset = useStore((s) => s.reset);

  useEffect(() => {
    ensureAuthInitialized();
  }, []);

  const enterGuestMode = useCallback(async () => {
    setGuestModeFlag(true);
    useStore.getState().setIsOnboarded(true);
    authSnapshot = { user: null, loading: false, authMode: 'guest' };
    await hydrateGuestStore();
    notifyListeners();
  }, []);

  const signIn = useCallback(async (email: string) => {
    if (!isSupabaseConfigured()) {
      throw new Error('Authentication service is not configured.');
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) throw new Error('Please enter a valid email address.');
    assertOtpAllowed(cleanEmail);

    const origin =
      typeof window !== 'undefined'
        ? window.location.origin
        : process.env.NEXT_PUBLIC_APP_URL || '';
    const { error } = await supabase.auth.signInWithOtp({
      email: cleanEmail,
      options: { emailRedirectTo: `${origin}/auth/callback` },
    });
    if (error) throw error;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      throw new Error('Authentication service is not configured.');
    }
    const origin =
      typeof window !== 'undefined'
        ? window.location.origin
        : process.env.NEXT_PUBLIC_APP_URL || '';
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${origin}/auth/callback`,
        queryParams: {
          prompt: 'select_account',
        },
      },
    });
    if (error) throw error;
  }, []);

  const signOut = useCallback(async () => {
    try {
      const uid = authSnapshot.user?.id;
      if (uid) {
        await flushPendingDeletes((ids) =>
          supabase.from('transactions').delete().in('id', ids).eq('user_id', uid)
        );
        await clearUserCache(uid);
        await clearUserOutbox(uid);
      }
    } catch {
      /* best effort */
    }

    try {
      await clearAllCache();
    } catch {
      /* best effort */
    }
    clearPendingDeleteTracking();
    resetFetchState();

    reset();
    clearFireFleetLocalStorage();
    authSnapshot = { user: null, loading: false, authMode: 'uninitialized' };
    useStore.getState().setAuthMode('uninitialized');
    notifyListeners();

    try {
      await supabase.auth.signOut();
    } catch (e) {
      console.warn('signOut: Supabase signOut failed', e);
      try {
        await supabase.auth.signOut({ scope: 'local' });
      } catch {
        /* best effort */
      }
    }
  }, [reset]);

  const effectiveIdentityId = user?.id ?? (authMode === 'guest' ? 'guest-local' : null);

  return {
    user,
    loading,
    authMode,
    isGuest: authMode === 'guest',
    hasAccess: Boolean(user) || authMode === 'guest',
    effectiveIdentityId,
    enterGuestMode,
    signIn,
    signInWithGoogle,
    signOut,
  };
}
