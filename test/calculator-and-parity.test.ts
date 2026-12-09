import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { evaluateMoneyExpression, appendCalculatorKey } from '../src/lib/calculator';
import {
  calculateDailyPace,
  computeFinishBudgetSummary,
  escapeCsvCell,
  parseTransactionsCsv,
  sortCategoriesByUsage,
  toDateInputValue,
} from '../src/lib/utils';
import { DEFAULT_CATEGORIES, type Budget, type Transaction } from '../src/lib/store';

interface MathVectors {
  expressionCases: Array<{
    id: string;
    expr: string;
    factor: number;
    expectedMinor: number;
    valid: boolean;
  }>;
  dailyPaceCases: Array<{
    id: string;
    strategy: 'even' | 'carry_next_day';
    budgetMinor: number;
    carryOverMinor: number;
    startDate: string;
    endDate: string;
    todayDate: string;
    priorExpenseMinor: number;
    priorRefundMinor: number;
    todayExpenseMinor: number;
    todayRefundMinor: number;
    expectedEffectiveDays: number;
    expectedDailyAllowanceMinor: number;
    expectedTodayNetMinor: number;
    expectedTodayRemainingMinor: number;
    expectedTotalRemainingMinor: number;
  }>;
}

const vectors = JSON.parse(
  readFileSync(resolve(process.cwd(), 'shared/firefleet-spec/math-vectors.json'), 'utf8')
) as MathVectors;

describe('cross-platform financial expression vectors', () => {
  it.each(vectors.expressionCases)('evaluates $id ($expr)', ({ expr, factor, expectedMinor, valid }) => {
    const res = evaluateMoneyExpression(expr, factor);
    expect(res.valid).toBe(valid);
    if (valid) {
      expect(res.minorUnits).toBe(expectedMinor);
    }
  });

  it('appends calculator keys without invalid operator sequences', () => {
    let s = '0';
    for (const k of ['1', '2', '0', '+', '-', '4', '5']) {
      s = appendCalculatorKey(s, k);
    }
    expect(s).toBe('120-45');
    expect(evaluateMoneyExpression(s, 100).minorUnits).toBe(7500);
  });
});

describe('cross-platform daily pace & strategy vectors', () => {
  it.each(vectors.dailyPaceCases)('computes $id accurately', (tc) => {
    const [y, m, d] = tc.todayDate.split('-').map(Number);
    const today = new Date(y, m - 1, d, 12, 0, 0);
    const yesterday = new Date(y, m - 1, d - 1, 12, 0, 0);

    const budget: Budget = {
      id: 'b-1',
      amount: tc.budgetMinor / 100,
      currency: 'INR',
      periodType: 'custom',
      startDate: tc.startDate,
      endDate: tc.endDate,
      userId: 'u-1',
      distributionStrategy: tc.strategy,
      carryOverCents: tc.carryOverMinor,
    };

    const txns: Transaction[] = [];
    if (tc.priorExpenseMinor > 0) {
      txns.push({
        id: 'p-exp',
        amount: tc.priorExpenseMinor / 100,
        category: 'food',
        comment: null,
        created_at: toDateInputValue(yesterday),
        userId: 'u-1',
        budgetId: 'b-1',
        entryType: 'expense',
      });
    }
    if (tc.priorRefundMinor > 0) {
      txns.push({
        id: 'p-ref',
        amount: tc.priorRefundMinor / 100,
        category: 'food',
        comment: null,
        created_at: toDateInputValue(yesterday),
        userId: 'u-1',
        budgetId: 'b-1',
        entryType: 'refund',
      });
    }
    if (tc.todayExpenseMinor > 0) {
      txns.push({
        id: 't-exp',
        amount: tc.todayExpenseMinor / 100,
        category: 'food',
        comment: null,
        created_at: toDateInputValue(today),
        userId: 'u-1',
        budgetId: 'b-1',
        entryType: 'expense',
      });
    }
    if (tc.todayRefundMinor > 0) {
      txns.push({
        id: 't-ref',
        amount: tc.todayRefundMinor / 100,
        category: 'food',
        comment: null,
        created_at: toDateInputValue(today),
        userId: 'u-1',
        budgetId: 'b-1',
        entryType: 'refund',
      });
    }

    const pace = calculateDailyPace(budget, txns, today);
    expect(pace.effectiveDays).toBe(tc.expectedEffectiveDays);
    expect(Math.round(pace.dailyAllowance * 100)).toBe(tc.expectedDailyAllowanceMinor);
    expect(Math.round(pace.todaySpent * 100)).toBe(tc.expectedTodayNetMinor);
    expect(Math.round(pace.todayRemaining * 100)).toBe(tc.expectedTodayRemainingMinor);

    const summary = computeFinishBudgetSummary(budget, txns, today);
    expect(Math.max(0, summary.restCents)).toBe(tc.expectedTotalRemainingMinor);
  });
});

describe('smart tag sorting & CSV roundtrip', () => {
  it('sorts most-used tags first', () => {
    const txs: Transaction[] = [
      { id: '1', amount: 20, category: 'travel', comment: null, created_at: '2026-12-09', userId: 'u', budgetId: 'b' },
      { id: '2', amount: 30, category: 'travel', comment: null, created_at: '2026-12-09', userId: 'u', budgetId: 'b' },
      { id: '3', amount: 15, category: 'bills', comment: null, created_at: '2026-12-09', userId: 'u', budgetId: 'b' },
    ];
    const sorted = sortCategoriesByUsage(DEFAULT_CATEGORIES, txs);
    expect(sorted[0].id).toBe('travel');
    expect(sorted[1].id).toBe('bills');
  });

  it('imports exported CSV transactions safely', () => {
    const csv = [
      ['Date', 'Category', 'Type', 'Amount', 'Currency', 'Comment'].map(escapeCsvCell).join(','),
      ['2026-12-09T10:00:00.000Z', 'food', 'expense', '125.5', 'INR', 'Lunch'].map(escapeCsvCell).join(','),
      ['2026-12-09T12:00:00.000Z', 'shopping', 'refund', '50', 'INR', 'Return'].map(escapeCsvCell).join(','),
    ].join('\n');

    const rows = parseTransactionsCsv(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ category: 'food', entryType: 'expense', amount: 125.5, comment: 'Lunch' });
    expect(rows[1]).toMatchObject({ category: 'shopping', entryType: 'refund', amount: 50, comment: 'Return' });
  });
});
