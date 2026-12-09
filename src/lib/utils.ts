import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import {
  type Transaction,
  type Budget,
  type Currency,
  type Category,
  type DistributionStrategy,
} from './store';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// ─── Currency Formatting ─────────────────────────────────────────────────────

const CURRENCY_CONFIG: Record<Currency, { locale: string; symbol: string; minorFactor: number }> = {
  INR: { locale: 'en-IN', symbol: '₹', minorFactor: 100 },
  USD: { locale: 'en-US', symbol: '$', minorFactor: 100 },
  EUR: { locale: 'de-DE', symbol: '€', minorFactor: 100 },
  GBP: { locale: 'en-GB', symbol: '£', minorFactor: 100 },
  JPY: { locale: 'ja-JP', symbol: '¥', minorFactor: 1 },
  AUD: { locale: 'en-AU', symbol: 'A$', minorFactor: 100 },
  CAD: { locale: 'en-CA', symbol: 'C$', minorFactor: 100 },
  CHF: { locale: 'de-CH', symbol: 'CHF', minorFactor: 100 },
  SGD: { locale: 'en-SG', symbol: 'S$', minorFactor: 100 },
  AED: { locale: 'en-AE', symbol: 'د.إ', minorFactor: 100 },
};

export const VALID_CURRENCIES: Currency[] = [
  'INR',
  'USD',
  'EUR',
  'GBP',
  'JPY',
  'AUD',
  'CAD',
  'CHF',
  'SGD',
  'AED',
];

export function isValidCurrency(c: unknown): c is Currency {
  return typeof c === 'string' && (VALID_CURRENCIES as string[]).includes(c);
}

export function getCurrencyMinorFactor(currency: Currency = 'INR'): number {
  return CURRENCY_CONFIG[isValidCurrency(currency) ? currency : 'INR']?.minorFactor ?? 100;
}

export function formatCurrency(amount: number, currency: Currency = 'INR'): string {
  const safeAmount = isFinite(amount) ? amount : 0;
  const safeCurrency = isValidCurrency(currency) ? currency : 'INR';
  const { locale } = CURRENCY_CONFIG[safeCurrency];
  const rounded = Math.round(safeAmount * 100) / 100;
  const hasDecimals = safeCurrency !== 'JPY' && Math.abs(rounded % 1) > 0.001;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: safeCurrency,
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  }).format(rounded);
}

export function formatNumberForCurrency(amount: number, currency: Currency = 'INR'): string {
  const safeAmount = isFinite(amount) ? amount : 0;
  const safeCurrency = isValidCurrency(currency) ? currency : 'INR';
  const { locale } = CURRENCY_CONFIG[safeCurrency];
  const rounded = Math.round(safeAmount * 100) / 100;
  const hasDecimals = safeCurrency !== 'JPY' && Math.abs(rounded % 1) > 0.001;
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  }).format(rounded);
}

/** Validate email format strictly without network call. */
export function isValidEmail(email: string): boolean {
  const trimmed = email.trim();
  if (!trimmed || trimmed.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

/** Validate YYYY-MM-DD calendar date string. */
export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

/** Escape a value for a CSV cell and neutralise spreadsheet formulas. */
export function escapeCsvCell(value: unknown): string {
  const text = String(value ?? '');
  const safeText = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}

export function getCurrencySymbol(currency: Currency = 'INR'): string {
  return CURRENCY_CONFIG[isValidCurrency(currency) ? currency : 'INR']?.symbol || '₹';
}

export function getCurrencyLocale(currency: Currency = 'INR'): string {
  return CURRENCY_CONFIG[isValidCurrency(currency) ? currency : 'INR']?.locale || 'en-IN';
}

// ─── Date Utilities ───────────────────────────────────────────────────────────

/**
 * Local calendar-date key (YYYY-MM-DD) for a Date or ISO string.
 */
export function localDateKey(date: string | Date): string {
  if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
  const d = typeof date === 'string' ? new Date(date) : date;
  if (isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function shiftDaysKey(base: Date, days: number): string {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return localDateKey(d);
}

export function parseDateOnly(date: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const d = new Date(date);
    return isNaN(d.getTime()) ? null : d;
  }
  const [y, m, day] = date.split('-').map(Number);
  const d = new Date(y, m - 1, day);
  return isNaN(d.getTime()) ? null : d;
}

/** Format a Date as YYYY-MM-DD using *local* calendar components. */
export function toDateInputValue(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function diffCalendarDays(startDate: string, endDate: string): number {
  const start = parseDateOnly(startDate);
  const end = parseDateOnly(endDate);
  if (!start || !end) return 0;
  start.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);
  return Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
}

export function getDaysLeft(endDate: string, today: Date = new Date()): number {
  const end = parseDateOnly(endDate);
  if (!end) return 0;
  const todayLocal = new Date(today);
  todayLocal.setHours(0, 0, 0, 0);
  const diffDays = Math.round((end.getTime() - todayLocal.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(0, diffDays);
}

export function formatDate(date: string | Date): string {
  const d = typeof date === 'string' ? parseDateOnly(date) : date;
  if (!d || isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function formatTime(date: string | Date): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  if (isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

export function isToday(date: string | Date): boolean {
  const key = localDateKey(date);
  return key !== '' && key === localDateKey(new Date());
}

export function isYesterday(date: string | Date): boolean {
  const key = localDateKey(date);
  return key !== '' && key === shiftDaysKey(new Date(), -1);
}

export function getRelativeDate(date: string | Date): string {
  if (isToday(date)) return 'Today';
  if (isYesterday(date)) return 'Yesterday';
  return formatDate(date);
}

// ─── Budget Calculations — integer-cent arithmetic to avoid float drift ──────

function toSignedCents(t: Transaction): number {
  const raw = Math.round((isFinite(t.amount) ? t.amount : 0) * 100);
  return t.entryType === 'refund' ? -raw : raw;
}

export function getGrossSpentAmount(transactions: Transaction[]): number {
  const totalCents = transactions.reduce((sum, t) => {
    if (t.entryType === 'refund') return sum;
    return sum + Math.round((isFinite(t.amount) ? t.amount : 0) * 100);
  }, 0);
  return totalCents / 100;
}

export function getRefundTotalAmount(transactions: Transaction[]): number {
  const totalCents = transactions.reduce((sum, t) => {
    if (t.entryType !== 'refund') return sum;
    return sum + Math.round((isFinite(t.amount) ? t.amount : 0) * 100);
  }, 0);
  return totalCents / 100;
}

/**
 * Net spent across transactions (expenses minus refunds) in integer cents.
 */
export function getSpentAmount(transactions: Transaction[]): number {
  const totalCents = transactions.reduce((sum, t) => sum + toSignedCents(t), 0);
  return totalCents / 100;
}

export function getEffectiveBudgetCents(budget: Budget): number {
  const baseCents = Math.round((isFinite(budget.amount) ? budget.amount : 0) * 100);
  const carry = Math.round(isFinite(budget.carryOverCents ?? 0) ? (budget.carryOverCents ?? 0) : 0);
  return Math.max(0, baseCents + carry);
}

export function getRemainingAmount(budget: Budget, transactions: Transaction[]): number {
  const spent = getSpentAmount(transactions);
  const budgetCents = getEffectiveBudgetCents(budget);
  const spentCents = Math.round(spent * 100);
  return Math.max(0, (budgetCents - spentCents) / 100);
}

export function getRestAmount(budget: Budget, transactions: Transaction[]): number {
  const spent = getSpentAmount(transactions);
  const budgetCents = getEffectiveBudgetCents(budget);
  const spentCents = Math.round(spent * 100);
  return (budgetCents - spentCents) / 100;
}

export function getSpentPercentage(budget: Budget, transactions: Transaction[]): number {
  const effective = getEffectiveBudgetCents(budget) / 100;
  if (!effective || effective <= 0) return 0;
  const spent = Math.max(0, getSpentAmount(transactions));
  return Math.min(100, (spent / effective) * 100);
}

export function calculateDailyBudget(remaining: number, daysLeft: number): number {
  if (daysLeft <= 0 || !isFinite(remaining)) return 0;
  return Math.round((remaining / daysLeft) * 100) / 100;
}

export interface DailyPaceMetrics {
  dailyAllowance: number;
  todaySpent: number;
  todayRemaining: number;
  effectiveDays: number;
  strategy: DistributionStrategy;
  effectivePool: number;
}

/**
 * Buckwheat-style daily pace calculation in integer cents.
 * Supports:
 * - 'even': spreads remaining start-of-day pool across remaining effective days.
 * - 'carry_next_day': tracks fixed baseline daily target + cumulative surplus/deficit.
 */
export function calculateDailyPace(
  budget: Budget,
  transactions: Transaction[],
  today: Date = new Date()
): DailyPaceMetrics {
  const todayKey = localDateKey(today);
  let todayCents = 0;
  let priorCents = 0;

  for (const t of transactions) {
    const signedCents = toSignedCents(t);
    if (localDateKey(t.created_at) === todayKey) {
      todayCents += signedCents;
    } else {
      priorCents += signedCents;
    }
  }

  const budgetCents = getEffectiveBudgetCents(budget);
  const remainingStartCents = Math.max(0, budgetCents - priorCents);
  const effectiveDays = Math.max(1, getDaysLeft(budget.endDate, today));
  const strategy: DistributionStrategy = budget.distributionStrategy ?? 'even';

  let dailyAllowanceCents: number;
  if (strategy === 'carry_next_day') {
    const totalDays = Math.max(1, diffCalendarDays(budget.startDate, budget.endDate));
    const elapsedDaysIncludingToday = Math.min(
      totalDays,
      Math.max(1, diffCalendarDays(budget.startDate, todayKey) + 1)
    );
    const baseDailyCents = Math.round(budgetCents / totalDays);
    const cumulativeTargetCents =
      elapsedDaysIncludingToday >= totalDays
        ? budgetCents
        : baseDailyCents * elapsedDaysIncludingToday;
    dailyAllowanceCents = Math.min(
      remainingStartCents,
      Math.max(0, cumulativeTargetCents - priorCents)
    );
  } else {
    const dailyAllowance = calculateDailyBudget(remainingStartCents / 100, effectiveDays);
    dailyAllowanceCents = Math.round(dailyAllowance * 100);
  }

  return {
    dailyAllowance: dailyAllowanceCents / 100,
    todaySpent: todayCents / 100,
    todayRemaining: (dailyAllowanceCents - todayCents) / 100,
    effectiveDays,
    strategy,
    effectivePool: budgetCents / 100,
  };
}

export interface PeriodFinishSummary {
  effectivePool: number;
  grossSpent: number;
  refundTotal: number;
  netSpent: number;
  restAmount: number;
  restCents: number;
  daysUsed: number;
  totalDays: number;
  dailyAverage: number;
}

export function computeFinishBudgetSummary(
  budget: Budget,
  transactions: Transaction[],
  asOfDate: Date = new Date()
): PeriodFinishSummary {
  const effectivePoolCents = getEffectiveBudgetCents(budget);
  const grossSpent = getGrossSpentAmount(transactions);
  const refundTotal = getRefundTotalAmount(transactions);
  const netSpent = getSpentAmount(transactions);
  const netSpentCents = Math.round(netSpent * 100);
  const restCents = effectivePoolCents - netSpentCents;
  const totalDays = Math.max(1, diffCalendarDays(budget.startDate, budget.endDate));
  const todayKey = localDateKey(asOfDate);
  const daysUsed = Math.max(
    1,
    Math.min(totalDays, diffCalendarDays(budget.startDate, todayKey) + 1)
  );

  return {
    effectivePool: effectivePoolCents / 100,
    grossSpent,
    refundTotal,
    netSpent,
    restAmount: restCents / 100,
    restCents,
    daysUsed,
    totalDays,
    dailyAverage: Math.round((Math.max(0, netSpent) / daysUsed) * 100) / 100,
  };
}

export function getBudgetStatus(percentage: number): 'safe' | 'warning' | 'danger' {
  if (percentage < 70) return 'safe';
  if (percentage < 90) return 'warning';
  return 'danger';
}

export function getBudgetColor(percentage: number): string {
  if (percentage < 70) return '#22c55e';
  if (percentage < 90) return '#eab308';
  return '#ef4444';
}

// ─── Transaction Grouping — local calendar dates avoid timezone grouping bugs ─

export interface TransactionGroup {
  date: string;
  label: string;
  total: number;
  transactions: Transaction[];
}

export function groupTransactionsByDate(transactions: Transaction[]): TransactionGroup[] {
  const groups: Map<string, Transaction[]> = new Map();

  for (const t of transactions) {
    const key = localDateKey(t.created_at);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(t);
  }

  return Array.from(groups.entries()).map(([date, txns]) => ({
    date,
    label: getRelativeDate(date),
    total: getSpentAmount(txns),
    transactions: txns,
  }));
}

// ─── Smart Tag Sorting (Buckwheat v4 style: most-used first) ────────────────

export function sortCategoriesByUsage(
  categories: Category[],
  transactions: Transaction[] = []
): Category[] {
  const txCounts = new Map<string, number>();
  for (const t of transactions) {
    txCounts.set(t.category, (txCounts.get(t.category) ?? 0) + 1);
  }

  return [...categories]
    .filter((c) => !c.isArchived)
    .sort((a, b) => {
      const scoreA = (a.usageCount ?? 0) + (txCounts.get(a.id) ?? 0) * 2;
      const scoreB = (b.usageCount ?? 0) + (txCounts.get(b.id) ?? 0) * 2;
      if (scoreB !== scoreA) return scoreB - scoreA;
      const timeA = a.lastUsedAt ? Date.parse(a.lastUsedAt) : 0;
      const timeB = b.lastUsedAt ? Date.parse(b.lastUsedAt) : 0;
      return timeB - timeA;
    });
}

// ─── CSV & JSON Backup Import/Export ─────────────────────────────────────────

export interface ImportedRow {
  created_at: string;
  category: string;
  amount: number;
  comment: string | null;
  entryType: 'expense' | 'refund';
}

export function parseTransactionsCsv(csvText: string): ImportedRow[] {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((line) => line.trim().length > 0);
  if (lines.length < 2) return [];

  const parseLine = (line: string): string[] => {
    const out: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current.trim());
    return out;
  };

  const headers = parseLine(lines[0]).map((h) => h.toLowerCase());
  const dateIdx = headers.findIndex((h) => h.includes('date'));
  const catIdx = headers.findIndex((h) => h.includes('cat') || h.includes('tag'));
  const amtIdx = headers.findIndex((h) => h.includes('amount'));
  const commentIdx = headers.findIndex((h) => h.includes('comment') || h.includes('note'));
  const typeIdx = headers.findIndex((h) => h.includes('type'));

  if (amtIdx === -1) return [];

  const parsed: ImportedRow[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseLine(lines[i]);
    const rawAmt = Number(cols[amtIdx]?.replace(/[^0-9.-]/g, ''));
    if (!isFinite(rawAmt) || rawAmt <= 0 || rawAmt > MAX_TRANSACTION_AMOUNT) continue;

    const rawDate = dateIdx >= 0 ? cols[dateIdx] : '';
    const dt = rawDate ? new Date(rawDate) : new Date();
    const created_at = isNaN(dt.getTime()) ? new Date().toISOString() : dt.toISOString();

    const rawCat = (catIdx >= 0 ? cols[catIdx] : 'other')
      .replace(/^'/, '')
      .trim()
      .toLowerCase()
      .slice(0, 50) || 'other';

    const rawComment = commentIdx >= 0 ? cols[commentIdx].replace(/^'/, '').trim().slice(0, 200) : '';
    const rawType = typeIdx >= 0 ? cols[typeIdx].toLowerCase() : 'expense';
    const entryType: 'expense' | 'refund' = rawType.includes('refund') ? 'refund' : 'expense';

    parsed.push({
      created_at,
      category: rawCat,
      amount: Math.round(rawAmt * 100) / 100,
      comment: rawComment || null,
      entryType,
    });
  }

  return parsed;
}

// ─── Amount Validation ───────────────────────────────────────────────────────

export const MAX_TRANSACTION_AMOUNT = 9_999_999;

export function validateAmount(amount: number): string | null {
  if (!isFinite(amount) || isNaN(amount)) return 'Please enter a valid amount';
  if (amount <= 0) return 'Amount must be greater than zero';
  if (amount > MAX_TRANSACTION_AMOUNT) return `Amount cannot exceed ${MAX_TRANSACTION_AMOUNT.toLocaleString()}`;
  return null;
}

// ─── Secure ID Generation ────────────────────────────────────────────────────

export function generateId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

// ─── Misc ─────────────────────────────────────────────────────────────────────

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
