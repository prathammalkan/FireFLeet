/**
 * src/lib/localVault.ts
 *
 * Dedicated IndexedDB persistence for:
 * 1. Zero-login Guest Mode (Buckwheat-style offline local storage)
 * 2. Account-isolated sync outbox queue for authenticated users
 *
 * Kept intentionally separate from src/lib/cache.ts so cached Supabase reads
 * and local guest budgets never bleed across user sessions.
 */

import type { Budget, Category, QuickPreset, Transaction } from './store';
import { DEFAULT_CATEGORIES, DEFAULT_QUICK_PRESETS } from './store';

const VAULT_DB_NAME = 'firefleet-local-vault-v1';
const VAULT_DB_VERSION = 1;

const STORES = {
  GUEST: 'guest_state',
  OUTBOX: 'sync_outbox',
} as const;

export interface GuestVaultSnapshot {
  activeBudget: Budget | null;
  pastBudgets: Budget[];
  transactions: Transaction[];
  categories: Category[];
  quickPresets: QuickPreset[];
  updatedAt: number;
}

export type SyncOperation =
  | {
      id: string;
      userId: string;
      kind: 'upsert_transaction';
      tx: Transaction;
      queuedAt: number;
    }
  | {
      id: string;
      userId: string;
      kind: 'delete_transaction';
      transactionId: string;
      queuedAt: number;
    }
  | {
      id: string;
      userId: string;
      kind: 'upsert_budget';
      budget: Budget;
      queuedAt: number;
    }
  | {
      id: string;
      userId: string;
      kind: 'upsert_category';
      category: Category;
      queuedAt: number;
    };

let _vaultDb: IDBDatabase | null = null;
let _vaultPromise: Promise<IDBDatabase | null> | null = null;

function openVaultDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (_vaultDb) return Promise.resolve(_vaultDb);
  if (_vaultPromise) return _vaultPromise;

  _vaultPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(VAULT_DB_NAME, VAULT_DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = (e.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(STORES.GUEST)) {
          db.createObjectStore(STORES.GUEST);
        }
        if (!db.objectStoreNames.contains(STORES.OUTBOX)) {
          db.createObjectStore(STORES.OUTBOX);
        }
      };
      req.onsuccess = (e) => {
        _vaultDb = (e.target as IDBOpenDBRequest).result;
        _vaultDb.onversionchange = () => {
          _vaultDb?.close();
          _vaultDb = null;
          _vaultPromise = null;
        };
        resolve(_vaultDb);
      };
      req.onerror = () => {
        _vaultPromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        _vaultPromise = null;
        resolve(null);
      };
    } catch {
      _vaultPromise = null;
      resolve(null);
    }
  });

  return _vaultPromise;
}

async function vaultGet<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openVaultDB();
  if (!db) return null;
  return new Promise<T | null>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function vaultPut<T>(storeName: string, key: string, val: T): Promise<void> {
  const db = await openVaultDB();
  if (!db) return;
  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(val, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function vaultDelete(storeName: string, key: string): Promise<void> {
  const db = await openVaultDB();
  if (!db) return;
  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

const GUEST_KEY = 'guest-vault-main';

export function emptyGuestSnapshot(): GuestVaultSnapshot {
  return {
    activeBudget: null,
    pastBudgets: [],
    transactions: [],
    categories: DEFAULT_CATEGORIES,
    quickPresets: DEFAULT_QUICK_PRESETS,
    updatedAt: Date.now(),
  };
}

export async function readGuestVault(): Promise<GuestVaultSnapshot> {
  const data = await vaultGet<GuestVaultSnapshot>(STORES.GUEST, GUEST_KEY);
  if (!data) return emptyGuestSnapshot();
  return {
    activeBudget: data.activeBudget ?? null,
    pastBudgets: Array.isArray(data.pastBudgets) ? data.pastBudgets : [],
    transactions: Array.isArray(data.transactions) ? data.transactions : [],
    categories:
      Array.isArray(data.categories) && data.categories.length > 0
        ? data.categories
        : DEFAULT_CATEGORIES,
    quickPresets:
      Array.isArray(data.quickPresets) && data.quickPresets.length > 0
        ? data.quickPresets
        : DEFAULT_QUICK_PRESETS,
    updatedAt: data.updatedAt ?? Date.now(),
  };
}

export async function writeGuestVault(snapshot: GuestVaultSnapshot): Promise<void> {
  await vaultPut(STORES.GUEST, GUEST_KEY, {
    ...snapshot,
    updatedAt: Date.now(),
  });
}

export async function clearGuestVault(): Promise<void> {
  await vaultDelete(STORES.GUEST, GUEST_KEY);
}

// ─── Outbox Operations (strictly keyed by userId) ────────────────────────────

export async function readUserOutbox(userId: string): Promise<SyncOperation[]> {
  if (!userId) return [];
  const list = await vaultGet<SyncOperation[]>(STORES.OUTBOX, `outbox:${userId}`);
  return Array.isArray(list) ? list : [];
}

export async function writeUserOutbox(userId: string, ops: SyncOperation[]): Promise<void> {
  if (!userId) return;
  await vaultPut(STORES.OUTBOX, `outbox:${userId}`, ops);
}

export async function appendUserOutboxOp(userId: string, op: SyncOperation): Promise<number> {
  if (!userId) return 0;
  const current = await readUserOutbox(userId);
  // Deduplicate redundant mutations for the same entity
  const filtered = current.filter((existing) => {
    if (op.kind === 'upsert_transaction' && existing.kind === 'upsert_transaction') {
      return existing.tx.id !== op.tx.id;
    }
    if (op.kind === 'delete_transaction' && existing.kind === 'upsert_transaction') {
      return existing.tx.id !== op.transactionId;
    }
    if (op.kind === 'upsert_budget' && existing.kind === 'upsert_budget') {
      return existing.budget.id !== op.budget.id;
    }
    return true;
  });
  const next = [...filtered, op];
  await writeUserOutbox(userId, next);
  return next.length;
}

export async function clearUserOutbox(userId: string): Promise<void> {
  if (!userId) return;
  await vaultDelete(STORES.OUTBOX, `outbox:${userId}`);
}

export function setGuestModeFlag(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (enabled) {
      localStorage.setItem('ff-guest-mode', '1');
      localStorage.setItem('ff-onboarded', '1');
      document.cookie = 'ff-guest=1; path=/; max-age=31536000; SameSite=Lax';
    } else {
      localStorage.removeItem('ff-guest-mode');
      document.cookie = 'ff-guest=; path=/; max-age=0; SameSite=Lax';
    }
  } catch {
    // storage disabled
  }
}

export function isGuestModeFlagged(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem('ff-guest-mode') === '1';
  } catch {
    return false;
  }
}
