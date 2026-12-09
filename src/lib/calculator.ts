/**
 * src/lib/calculator.ts
 *
 * Cross-platform arithmetic expression evaluator matching
 * shared/firefleet-spec/math-vectors.json (TypeScript <-> Kotlin parity).
 *
 * Features:
 * - Supports +, -, *, ×, /, ÷, decimal point, and trailing operator tolerance
 * - Standard operator precedence (* and / before + and -)
 * - Exact rounding to currency minor units (100 for cents/paise, 1 for JPY)
 * - Rejects division by zero and amounts exceeding MAX_MONEY_AMOUNT
 */

export const MAX_MONEY_AMOUNT = 9_999_999;

export interface ExpressionResult {
  valid: boolean;
  amount: number;
  minorUnits: number;
  hasOperator: boolean;
  error?: string;
}

const OP_MAP: Record<string, string> = {
  '×': '*',
  '÷': '/',
  '−': '-',
};

function normalizeExpression(raw: string): string {
  return raw
    .trim()
    .replace(/[×÷−]/g, (ch) => OP_MAP[ch] ?? ch)
    .replace(/\s+/g, '');
}

type Token = { type: 'num'; value: number } | { type: 'op'; value: '+' | '-' | '*' | '/' };

function tokenize(expr: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];

    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let dotSeen = false;
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        if (expr[i] === '.') {
          if (dotSeen) return null;
          dotSeen = true;
        }
        numStr += expr[i];
        i += 1;
      }
      const parsed = numStr === '.' ? 0 : Number(numStr);
      if (!isFinite(parsed)) return null;
      tokens.push({ type: 'num', value: parsed });
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      // Handle leading unary +/- or unary +/- after operator cleanly
      if (tokens.length === 0) {
        if (ch === '+') {
          i += 1;
          continue;
        }
        return null; // Reject negative starting expense amounts
      }
      const prev = tokens[tokens.length - 1];
      if (prev.type === 'op') {
        // Replace previous operator when user taps a different operator
        tokens[tokens.length - 1] = { type: 'op', value: ch };
      } else {
        tokens.push({ type: 'op', value: ch });
      }
      i += 1;
      continue;
    }

    return null;
  }

  // Strip trailing operator for live preview & Buckwheat-style trailing operator safety
  while (tokens.length > 0 && tokens[tokens.length - 1].type === 'op') {
    tokens.pop();
  }

  return tokens;
}

/**
 * Evaluate a calculator expression into currency amount & integer minor units.
 */
export function evaluateMoneyExpression(
  rawExpr: string,
  minorFactor: number = 100
): ExpressionResult {
  const factor = minorFactor === 1 ? 1 : 100;
  const cleaned = normalizeExpression(rawExpr);

  if (!cleaned) {
    return { valid: true, amount: 0, minorUnits: 0, hasOperator: false };
  }

  const hasOperator = /[+\-*/]/.test(cleaned.slice(1));
  const tokens = tokenize(cleaned);

  if (!tokens || tokens.length === 0) {
    return {
      valid: false,
      amount: 0,
      minorUnits: 0,
      hasOperator,
      error: 'Invalid expression',
    };
  }

  // Pass 1: evaluate * and /
  const pass1: Token[] = [tokens[0]];
  for (let i = 1; i < tokens.length; i += 2) {
    const op = tokens[i];
    const rhs = tokens[i + 1];
    if (!op || op.type !== 'op' || !rhs || rhs.type !== 'num') break;

    if (op.value === '*' || op.value === '/') {
      const lhs = pass1.pop();
      if (!lhs || lhs.type !== 'num') {
        return { valid: false, amount: 0, minorUnits: 0, hasOperator, error: 'Invalid expression' };
      }
      if (op.value === '/' && rhs.value === 0) {
        return {
          valid: false,
          amount: 0,
          minorUnits: 0,
          hasOperator,
          error: 'Cannot divide by zero',
        };
      }
      const val = op.value === '*' ? lhs.value * rhs.value : lhs.value / rhs.value;
      pass1.push({ type: 'num', value: val });
    } else {
      pass1.push(op, rhs);
    }
  }

  // Pass 2: evaluate + and -
  const first = pass1[0];
  if (!first || first.type !== 'num') {
    return { valid: false, amount: 0, minorUnits: 0, hasOperator, error: 'Invalid expression' };
  }
  let acc = first.value;
  for (let i = 1; i < pass1.length; i += 2) {
    const op = pass1[i];
    const rhs = pass1[i + 1];
    if (!op || op.type !== 'op' || !rhs || rhs.type !== 'num') break;
    acc = op.value === '+' ? acc + rhs.value : acc - rhs.value;
  }

  if (!isFinite(acc) || isNaN(acc)) {
    return { valid: false, amount: 0, minorUnits: 0, hasOperator, error: 'Invalid result' };
  }

  // Scale in integer minor units (e.g. 0.1 + 0.2 -> 30 cents)
  const minorUnits = Math.round(acc * factor);
  const amount = minorUnits / factor;

  if (minorUnits < 0) {
    return {
      valid: false,
      amount: 0,
      minorUnits: 0,
      hasOperator,
      error: 'Amount must be positive',
    };
  }

  if (amount > MAX_MONEY_AMOUNT) {
    return {
      valid: false,
      amount: 0,
      minorUnits: 0,
      hasOperator,
      error: `Amount cannot exceed ${MAX_MONEY_AMOUNT.toLocaleString()}`,
    };
  }

  return { valid: true, amount, minorUnits, hasOperator };
}

/**
 * Append a keypad token cleanly to an existing calculator expression string.
 */
export function appendCalculatorKey(prev: string, key: string): string {
  if (key === 'C' || key === 'AC') return '0';

  if (key === '⌫') {
    const next = prev.length > 1 ? prev.slice(0, -1) : '0';
    return next === '' ? '0' : next;
  }

  const normalizedKey = OP_MAP[key] ?? key;
  const isOp = /^[+\-*/]$/.test(normalizedKey);
  const displayOp =
    normalizedKey === '*' ? '×' : normalizedKey === '/' ? '÷' : normalizedKey;

  if (isOp) {
    if (prev === '0' && normalizedKey !== '-') return prev;
    if (/[+\-*/×÷]$/.test(prev)) {
      return prev.slice(0, -1) + displayOp;
    }
    if (prev.endsWith('.')) {
      return `${prev}0${displayOp}`;
    }
    return prev.length < 24 ? `${prev}${displayOp}` : prev;
  }

  // Determine current number segment after last operator
  const lastSegment = prev.split(/[+\-*/×÷]/).pop() ?? prev;

  if (key === '.') {
    if (lastSegment.includes('.')) return prev;
    if (lastSegment === '') return `${prev}0.`;
    return prev.length < 24 ? `${prev}.` : prev;
  }

  if (lastSegment.includes('.')) {
    const [, dec] = lastSegment.split('.');
    if (dec && dec.length >= 2) return prev;
  }

  if (prev === '0') return key;
  if (lastSegment === '0') return `${prev.slice(0, -1)}${key}`;
  if (prev.length >= 24) return prev;
  return `${prev}${key}`;
}
