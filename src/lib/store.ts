import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export type PeriodType = 'weekly' | 'monthly' | 'custom';

export type Currency =
  | 'INR'
  | 'USD'
  | 'EUR'
  | 'GBP'
  | 'JPY'
  | 'AUD'
  | 'CAD'
  | 'CHF'
  | 'SGD'
  | 'AED';

export type DistributionStrategy = 'even' | 'carry_next_day';
export type BudgetStatus = 'active' | 'completed' | 'archived';
export type TransactionEntryType = 'expense' | 'refund';
export type AppTheme = 'dark' | 'amoled' | 'light';
export type HomeLayoutMode = 'calculator' | 'dashboard';
export type AuthMode = 'uninitialized' | 'guest' | 'authenticated';

export interface Budget {
  id: string;
  amount: number;
  currency: Currency;
  periodType: PeriodType;
  startDate: string;
  endDate: string;
  userId: string;
  status?: BudgetStatus;
  finishedAt?: string | null;
  distributionStrategy?: DistributionStrategy;
  carryOverCents?: number;
  autoAddRest?: boolean;
}

export interface Category {
  id: string;
  name: string;
  emoji: string;
  color: string;
  slug?: string;
  usageCount?: number;
  lastUsedAt?: string | null;
  isCustom?: boolean;
  isArchived?: boolean;
}

export interface Transaction {
  id: string;
  amount: number;
  category: string;
  comment: string | null;
  created_at: string;
  userId: string;
  budgetId: string;
  entryType?: TransactionEntryType;
  clientTxId?: string;
}

export interface QuickPreset {
  id: string;
  label: string;
  amount: number;
  category: string;
  emoji: string;
}

export interface StoreUser {
  id: string;
  email: string;
  name?: string;
  avatarUrl?: string;
}

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'food',          name: 'Food',          emoji: '🍔', color: '#f97316', slug: 'food', usageCount: 0 },
  { id: 'transport',     name: 'Transport',     emoji: '🚗', color: '#3b82f6', slug: 'transport', usageCount: 0 },
  { id: 'shopping',      name: 'Shopping',      emoji: '🛍️', color: '#a855f7', slug: 'shopping', usageCount: 0 },
  { id: 'entertainment', name: 'Entertainment', emoji: '🎬', color: '#ec4899', slug: 'entertainment', usageCount: 0 },
  { id: 'health',        name: 'Health',        emoji: '💊', color: '#22c55e', slug: 'health', usageCount: 0 },
  { id: 'bills',         name: 'Bills',         emoji: '🧾', color: '#eab308', slug: 'bills', usageCount: 0 },
  { id: 'travel',        name: 'Travel',        emoji: '✈️', color: '#06b6d4', slug: 'travel', usageCount: 0 },
  { id: 'education',     name: 'Education',     emoji: '📚', color: '#8b5cf6', slug: 'education', usageCount: 0 },
  { id: 'other',         name: 'Other',         emoji: '💸', color: '#9ca3af', slug: 'other', usageCount: 0 },
];

export const DEFAULT_QUICK_PRESETS: QuickPreset[] = [
  { id: 'preset-coffee', label: 'Coffee', amount: 50, category: 'food', emoji: '☕' },
  { id: 'preset-transit', label: 'Transit', amount: 40, category: 'transport', emoji: '🚌' },
  { id: 'preset-lunch', label: 'Lunch', amount: 150, category: 'food', emoji: '🍱' },
];

interface FireFleetState {
  currentUser: StoreUser | null;
  authMode: AuthMode;
  isOnboarded: boolean;
  budget: Budget | null;
  pastBudgets: Budget[];
  transactions: Transaction[];
  categories: Category[];
  quickPresets: QuickPreset[];
  isLoading: boolean;
  theme: AppTheme;
  homeLayout: HomeLayoutMode;
  hideBalances: boolean;
  pendingSyncCount: number;

  setCurrentUser: (user: StoreUser | null) => void;
  setAuthMode: (mode: AuthMode) => void;
  setIsOnboarded: (val: boolean) => void;
  setBudget: (budget: Budget | null) => void;
  setPastBudgets: (budgets: Budget[]) => void;
  addTransaction: (transaction: Transaction) => void;
  deleteTransaction: (id: string) => void;
  updateTransaction: (id: string, transaction: Partial<Transaction>) => void;
  setTransactions: (transactions: Transaction[]) => void;
  setCategories: (categories: Category[]) => void;
  recordCategoryUsage: (categoryId: string) => void;
  setQuickPresets: (presets: QuickPreset[]) => void;
  setIsLoading: (loading: boolean) => void;
  setTheme: (theme: AppTheme) => void;
  setHomeLayout: (layout: HomeLayoutMode) => void;
  setHideBalances: (hide: boolean) => void;
  setPendingSyncCount: (count: number) => void;
  reset: () => void;
}

const initialState = {
  currentUser: null,
  authMode: 'uninitialized' as AuthMode,
  isOnboarded: false,
  budget: null,
  pastBudgets: [] as Budget[],
  transactions: [] as Transaction[],
  categories: DEFAULT_CATEGORIES,
  quickPresets: DEFAULT_QUICK_PRESETS,
  isLoading: false,
  theme: 'dark' as AppTheme,
  homeLayout: 'calculator' as HomeLayoutMode,
  hideBalances: false,
  pendingSyncCount: 0,
};

export const useStore = create<FireFleetState>()(
  persist(
    (set) => ({
      ...initialState,

      setCurrentUser: (user) => set({ currentUser: user }),
      setAuthMode: (authMode) => set({ authMode }),
      setIsOnboarded: (val) => set({ isOnboarded: val }),
      setBudget: (budget) => set({ budget }),
      setPastBudgets: (pastBudgets) => set({ pastBudgets }),
      addTransaction: (transaction) =>
        set((state) => ({ transactions: [transaction, ...state.transactions] })),
      deleteTransaction: (id) =>
        set((state) => ({ transactions: state.transactions.filter((t) => t.id !== id) })),
      updateTransaction: (id, updated) =>
        set((state) => ({
          transactions: state.transactions.map((t) =>
            t.id === id ? { ...t, ...updated } : t
          ),
        })),
      setTransactions: (transactions) => set({ transactions }),
      setCategories: (categories) => set({ categories }),
      recordCategoryUsage: (categoryId) =>
        set((state) => ({
          categories: state.categories.map((c) =>
            c.id === categoryId
              ? {
                  ...c,
                  usageCount: (c.usageCount ?? 0) + 1,
                  lastUsedAt: new Date().toISOString(),
                }
              : c
          ),
        })),
      setQuickPresets: (quickPresets) => set({ quickPresets }),
      setIsLoading: (isLoading) => set({ isLoading }),
      setTheme: (theme) => set({ theme }),
      setHomeLayout: (homeLayout) => set({ homeLayout }),
      setHideBalances: (hideBalances) => set({ hideBalances }),
      setPendingSyncCount: (pendingSyncCount) => set({ pendingSyncCount }),
      reset: () =>
        set((state) => ({
          ...initialState,
          theme: state.theme,
          homeLayout: state.homeLayout,
          hideBalances: state.hideBalances,
          isOnboarded: state.isOnboarded,
          categories: DEFAULT_CATEGORIES,
          quickPresets: DEFAULT_QUICK_PRESETS,
        })),
    }),
    {
      name: 'firefleet-storage',
      storage: createJSONStorage(() => localStorage),
      // SEC-01 FIX: Only persist non-sensitive UI state.
      // Financial data (budget, transactions, pastBudgets) is NEVER stored in localStorage.
      partialize: (state) => ({
        isOnboarded: state.isOnboarded,
        theme: state.theme,
        homeLayout: state.homeLayout,
        hideBalances: state.hideBalances,
      }),
    }
  )
);
