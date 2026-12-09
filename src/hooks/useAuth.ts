'use client';

import { useEffect, useCallback, useSyncExternalStore } from 'react';
import { getSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase';
import { useStore } from '@/lib/store';
import { clearPendingDeleteTracking, flushPendingDeletes } from '@/lib/pendingDeletes';
import { clearAllCache, clearUserCache } from '@/lib/cache';
import { assertOtpAllowed, resetFetchState } from '@/lib/rateLimit';
import { isValidEmail } from '@/lib/utils';
import type { Session, AuthChangeEvent, User } from '@supabase/supabase-js';

// Stable singleton — same reference on every render
const supabase = getSupabaseBrowserClient();

const AUTH_BOOTSTRAP_TIMEOUT_MS = 3500;

interface AuthSnapshot {
  user: User | null;
  loading: boolean;
}

let authSnapshot: AuthSnapshot = { user: null, loading: true };
let authInitialized = false;
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const listener of listeners) listener();
}

/**
 * Clear all FireFleet localStorage keys (`firefleet-storage` and `ff-*`).
 */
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
  } catch {
    // SSR / storage unavailable
  }
}

function applySharedSession(session: Session | null) {
  const u = session?.user ?? null;
  const prevId = authSnapshot.user?.id ?? null;
  const nextId = u?.id ?? null;

  // Isolate accounts if session changes externally (token expiry, multi-tab switch)
  if (prevId && prevId !== nextId) {
    clearPendingDeleteTracking();
    resetFetchState();
    useStore.getState().reset();
    void clearUserCache(prevId);
  }

  authSnapshot = { user: u, loading: false };
  useStore.getState().setCurrentUser(
    u ? { id: u.id, email: u.email ?? '', name: u.user_metadata?.full_name } : null
  );
  notifyListeners();
}

function ensureAuthInitialized() {
  if (authInitialized || typeof window === 'undefined') return;
  authInitialized = true;

  if (!isSupabaseConfigured()) {
    applySharedSession(null);
    return;
  }

  let settled = false;
  const timeout = setTimeout(() => {
    if (!settled) {
      settled = true;
      // Do not keep mobile users trapped on a loading skeleton if network stalls
      authSnapshot = { ...authSnapshot, loading: false };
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

const SERVER_AUTH_SNAPSHOT: AuthSnapshot = { user: null, loading: true };
function getServerAuthSnapshot(): AuthSnapshot {
  return SERVER_AUTH_SNAPSHOT;
}

export function useAuth() {
  const { user, loading } = useSyncExternalStore(
    subscribeAuth,
    getAuthSnapshot,
    getServerAuthSnapshot
  );
  const reset = useStore((s) => s.reset);

  useEffect(() => {
    ensureAuthInitialized();
  }, []);

  const signIn = useCallback(async (email: string) => {
    if (!isSupabaseConfigured()) {
      throw new Error('Authentication service is not configured.');
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) throw new Error('Please enter a valid email address.');
    assertOtpAllowed(cleanEmail);

    const origin = typeof window !== 'undefined'
      ? window.location.origin
      : (process.env.NEXT_PUBLIC_APP_URL || '');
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
    const origin = typeof window !== 'undefined'
      ? window.location.origin
      : (process.env.NEXT_PUBLIC_APP_URL || '');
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
    // Commit any delete still inside its undo window *before* the session
    // is torn down (otherwise RLS would reject it and the row would survive).
    try {
      const uid = authSnapshot.user?.id;
      if (uid) {
        await flushPendingDeletes((ids) =>
          supabase.from('transactions').delete().in('id', ids).eq('user_id', uid)
        );
        // Clear account-isolated IndexedDB cache before tearing down the session
        await clearUserCache(uid);
      }
    } catch { /* best effort */ }

    // Unconditionally clear all IndexedDB stores & localStorage keys even if
    // authBootstrap timed out and authSnapshot.user was null.
    try {
      await clearAllCache();
    } catch { /* best effort */ }
    clearPendingDeleteTracking();
    resetFetchState();

    // SEC-07 FIX: Clear all in-memory financial data before signing out.
    reset();
    clearFireFleetLocalStorage();
    authSnapshot = { user: null, loading: false };
    notifyListeners();

    try { await supabase.auth.signOut(); } catch (e) {
      console.warn('signOut: Supabase signOut failed', e);
      try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* best effort */ }
    }
  }, [reset]);

  return { user, loading, signIn, signInWithGoogle, signOut };
}
