import { Holding } from '../models/portfolio';
import { transactionCashFlow } from './transaction.utils';

export interface CashFlow {
  date: number; // epoch ms
  amount: number; // positive = received by investor
}

const DAY_MS = 24 * 60 * 60 * 1000;
const YEAR_MS = 365 * DAY_MS;

/** All transaction cash flows across holdings, sorted by date. */
export function buildTransactionCashFlows(holdings: Holding[]): CashFlow[] {
  return holdings
    .flatMap((holding) =>
      (holding.transactions ?? []).map((t) => ({
        date: t.date,
        amount: transactionCashFlow(t),
      })),
    )
    .filter((flow) => flow.amount !== 0)
    .sort((a, b) => a.date - b.date);
}

/**
 * Extended IRR for irregular dates: solves
 * Σ amountᵢ / (1+r)^((dateᵢ − firstDate) / 365d) = 0.
 * Returns a fraction (0.329 ≈ 32.9%/yr) or undefined when no
 * trustworthy solution exists (single-sided flows, < 1 day span,
 * or no convergence). Newton–Raphson with bisection fallback.
 */
export function calculateXirr(flows: CashFlow[]): number | undefined {
  const usable = flows
    .filter((f) => f.amount !== 0 && Number.isFinite(f.date))
    .sort((a, b) => a.date - b.date);

  if (usable.length < 2) return undefined;

  const hasPositive = usable.some((f) => f.amount > 0);
  const hasNegative = usable.some((f) => f.amount < 0);
  if (!hasPositive || !hasNegative) return undefined;

  const firstDate = usable[0].date;
  const lastDate = usable[usable.length - 1].date;
  if (lastDate - firstDate < DAY_MS) return undefined;

  const npv = (rate: number): number =>
    usable.reduce(
      (sum, f) =>
        sum + f.amount / Math.pow(1 + rate, (f.date - firstDate) / YEAR_MS),
      0,
    );
  const derivative = (rate: number): number =>
    usable.reduce(
      (sum, f) =>
        sum +
        f.amount *
          -((f.date - firstDate) / YEAR_MS) *
          Math.pow(1 + rate, -((f.date - firstDate) / YEAR_MS) - 1),
      0,
    );

  // Newton–Raphson from the conventional 10% guess.
  let rate = 0.1;
  for (let i = 0; i < 100; i++) {
    const value = npv(rate);
    if (Math.abs(value) < 1e-7) return rate;
    const slope = derivative(rate);
    if (!Number.isFinite(slope) || slope === 0) break;
    const next = rate - value / slope;
    if (!Number.isFinite(next) || next <= -1) break;
    if (Math.abs(next - rate) < 1e-10) return next;
    rate = next;
  }

  // Bisection fallback on (−99.9999%, expanding upper bound].
  let lo = -0.999999;
  let hi = 10;
  let fLo = npv(lo);
  let fHi = npv(hi);
  for (let i = 0; i < 60 && fLo * fHi > 0; i++) {
    hi = hi * 2 + 1;
    fHi = npv(hi);
  }
  if (fLo * fHi > 0) return undefined;

  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    const fMid = npv(mid);
    if (Math.abs(fMid) < 1e-7 || hi - lo < 1e-10) return mid;
    if (fLo * fMid <= 0) {
      hi = mid;
    } else {
      lo = mid;
      fLo = fMid;
    }
  }

  return (lo + hi) / 2;
}

function hasLiveTerminalValue(holding: Holding): boolean {
  return (
    !!holding.marketValue ||
    !!holding.quote?.nse?.price ||
    !!holding.quote?.bse?.price
  );
}

function terminalValueOf(holding: Holding): number {
  if ((holding.quantity || 0) <= 0) return 0;
  if (holding.marketValue) return holding.marketValue;
  const price = (holding.quote?.nse?.price ??
    holding.quote?.bse?.price) as number;

  return price * (holding.quantity || 0);
}

/**
 * Lifetime XIRR for one holding. Terminal value is the holding's
 * current market value (0 for fully-sold holdings). An active
 * holding without any live price is not computable (undefined).
 */
export function calculateHoldingXirr(
  holding: Holding,
  now: number = Date.now(),
): number | undefined {
  const quantity = holding.quantity || 0;
  if (quantity > 0 && !hasLiveTerminalValue(holding)) return undefined;

  const terminal = terminalValueOf(holding);
  const flows = buildTransactionCashFlows([holding]);
  if (terminal > 0) flows.push({ date: now, amount: terminal });

  return calculateXirr(flows);
}

/**
 * Lifetime XIRR for the whole portfolio (all holdings including
 * sold-out ones; terminal = current market value of active ones).
 * Undefined if any active holding has no live price.
 */
export function calculatePortfolioXirr(
  holdings: Holding[],
  now: number = Date.now(),
): number | undefined {
  // Mirror the per-holding display rule (hidden under 30 days): a
  // portfolio younger than 30 days annualizes a few days of movement
  // into a meaningless percentage, so it is not reported at all.
  const firstTransactionDate = holdings.reduce<number | undefined>(
    (earliest, holding) => {
      for (const transaction of holding.transactions ?? []) {
        if (
          Number.isFinite(transaction.date) &&
          (earliest === undefined || transaction.date < earliest)
        ) {
          earliest = transaction.date;
        }
      }
      return earliest;
    },
    undefined,
  );
  if (
    firstTransactionDate === undefined ||
    now - firstTransactionDate < 30 * DAY_MS
  ) {
    return undefined;
  }

  const hasActiveWithoutPrice = holdings.some(
    (h) => (h.quantity || 0) > 0 && !hasLiveTerminalValue(h),
  );
  if (hasActiveWithoutPrice) return undefined;

  const terminal = holdings.reduce((sum, h) => sum + terminalValueOf(h), 0);
  const flows = buildTransactionCashFlows(holdings);
  if (terminal > 0) flows.push({ date: now, amount: terminal });

  return calculateXirr(flows);
}
