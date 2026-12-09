import {
  calculateDailyPace,
  getCurrencyLocale,
  getRemainingAmount,
  getSpentAmount,
  localDateKey,
  parseDateOnly,
  toDateInputValue,
} from '../src/lib/utils';
import type { Budget, Transaction } from '../src/lib/store';

const transaction = (amount: number, createdAt = '2026-10-27T00:00:00.000Z'): Transaction => ({
  id: `${amount}-${createdAt}`,
  amount,
  category: 'food',
  comment: null,
  created_at: createdAt,
  userId: 'user-1',
  budgetId: 'budget-1',
});

describe('financial calculations', () => {
  it('sums decimal amounts in integer minor units', () => {
    expect(getSpentAmount([transaction(0.1), transaction(0.2)])).toBe(0.3);
  });

  it('never reports a negative remaining budget', () => {
    const budget: Budget = {
      id: 'budget-1', amount: 10, currency: 'INR', periodType: 'monthly',
      startDate: '2026-10-01', endDate: '2026-10-31', userId: 'user-1',
    };
    expect(getRemainingAmount(budget, [transaction(12)])).toBe(0);
  });

  it('computes Buckwheat-style daily allowance and live today headroom', () => {
    const today = new Date();
    const end = new Date(today);
    end.setDate(end.getDate() + 5);
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    const budget: Budget = {
      id: 'budget-1',
      amount: 1500,
      currency: 'INR',
      periodType: 'weekly',
      startDate: toDateInputValue(yesterday),
      endDate: toDateInputValue(end),
      userId: 'user-1',
    };

    const txns = [
      transaction(500, yesterday.toISOString()), // prior day -> 1000 left across 5 days = 200/day
      transaction(75, today.toISOString()),      // today -> 125 left today
    ];

    const pace = calculateDailyPace(budget, txns, today);
    expect(pace.effectiveDays).toBe(5);
    expect(pace.dailyAllowance).toBe(200);
    expect(pace.todaySpent).toBe(75);
    expect(pace.todayRemaining).toBe(125);
  });

  it('treats the final budget day as 1 effective day', () => {
    const today = new Date();
    const budget: Budget = {
      id: 'budget-1',
      amount: 500,
      currency: 'USD',
      periodType: 'custom',
      startDate: toDateInputValue(today),
      endDate: toDateInputValue(today),
      userId: 'user-1',
    };

    const pace = calculateDailyPace(budget, [transaction(600, today.toISOString())], today);
    expect(pace.effectiveDays).toBe(1);
    expect(pace.dailyAllowance).toBe(500);
    expect(pace.todayRemaining).toBe(-100);
  });
});

describe('localDateKey', () => {
  it('preserves date-only database values', () => {
    expect(localDateKey('2026-10-27')).toBe('2026-10-27');
  });

  it('parses YYYY-MM-DD as local calendar date without shifting', () => {
    const dt = parseDateOnly('2026-10-27');
    expect(dt).not.toBeNull();
    expect(dt?.getFullYear()).toBe(2026);
    expect(dt?.getMonth()).toBe(9);
    expect(dt?.getDate()).toBe(27);
  });
});

describe('getCurrencyLocale', () => {
  it('maps each supported currency to its matching locale', () => {
    expect(getCurrencyLocale('INR')).toBe('en-IN');
    expect(getCurrencyLocale('USD')).toBe('en-US');
    expect(getCurrencyLocale('EUR')).toBe('de-DE');
    expect(getCurrencyLocale('GBP')).toBe('en-GB');
    expect(getCurrencyLocale('JPY')).toBe('ja-JP');
    expect(getCurrencyLocale('AUD')).toBe('en-AU');
    expect(getCurrencyLocale('CAD')).toBe('en-CA');
  });
});
