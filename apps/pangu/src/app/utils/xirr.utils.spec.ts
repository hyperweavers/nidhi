import { Holding, TransactionType } from '../models/portfolio';
import {
  calculateHoldingXirr,
  calculatePortfolioXirr,
  calculateXirr,
} from './xirr.utils';

const D = (ymd: string): number => new Date(`${ymd}T00:00:00+05:30`).getTime();

function holding(partial: Partial<Holding>): Holding {
  return {
    name: 'Test Co',
    scripCode: {},
    vendorCode: { etm: { primary: 'TEST' } },
    transactions: [],
    ...partial,
  } as Holding;
}

describe('calculateXirr', () => {
  it('matches the plan fixture (-1000, -1100 after ~6m, +2600 after 1y ≈ 32.9%)', () => {
    const xirr = calculateXirr([
      { date: D('2024-01-01'), amount: -1000 },
      { date: D('2024-07-01'), amount: -1100 },
      { date: D('2025-01-01'), amount: 2600 },
    ]);

    expect(xirr).toBeDefined();
    expect(xirr as number).toBeCloseTo(0.329, 2);
  });

  it('simple one-year gain', () => {
    const xirr = calculateXirr([
      { date: D('2024-01-01'), amount: -1000 },
      { date: D('2025-01-01'), amount: 1200 },
    ]);

    expect(xirr as number).toBeCloseTo(0.199, 2);
  });

  it('ignores zero-amount flows', () => {
    const xirr = calculateXirr([
      { date: D('2024-01-01'), amount: -1000 },
      { date: D('2024-06-01'), amount: 0 },
      { date: D('2025-01-01'), amount: 1200 },
    ]);
    expect(xirr as number).toBeCloseTo(0.199, 2);
  });

  it('uses BSE quote terminal value when market value is absent', () => {
    const h = holding({
      quantity: 10,
      marketValue: 0,
      quote: {
        bse: {
          price: 200,
          change: { direction: 'UP' as never, percentage: 0, value: 0 },
        },
      },
      transactions: [
        {
          id: 'b',
          type: TransactionType.BUY,
          date: D('2024-01-01'),
          quantity: 10,
          price: 100,
        },
      ],
    });
    const xirr = calculateHoldingXirr(h, D('2025-01-01'));
    expect(xirr as number).toBeCloseTo(0.99, 1);
  });

  it('uses NSE quote terminal value when market value is absent', () => {
    const h = holding({
      quantity: 10,
      marketValue: 0,
      quote: {
        nse: {
          price: 200,
          change: { direction: 'UP' as never, percentage: 0, value: 0 },
        },
      },
      transactions: [
        {
          id: 'b',
          type: TransactionType.BUY,
          date: D('2024-01-01'),
          quantity: 10,
          price: 100,
        },
      ],
    });
    expect(calculateHoldingXirr(h, D('2025-01-01')) as number).toBeCloseTo(
      0.99,
      1,
    );
  });

  it('bonus transactions add no cash flow to XIRR', () => {
    const h = holding({
      quantity: 20,
      marketValue: 2200,
      quote: {
        nse: {
          price: 110,
          change: { direction: 'UP' as never, percentage: 0, value: 0 },
        },
      },
      transactions: [
        {
          id: 'b',
          type: TransactionType.BUY,
          date: D('2024-01-01'),
          quantity: 10,
          price: 100,
        },
        {
          id: 'bo',
          type: TransactionType.BONUS,
          date: D('2024-07-01'),
          quantity: 10,
          price: 0,
        },
      ],
    });
    const xirr = calculateHoldingXirr(h, D('2025-01-01'));
    expect(xirr as number).toBeCloseTo(1.19, 1);
  });

  it('returns undefined for single-sided flows', () => {
    expect(
      calculateXirr([
        { date: D('2024-01-01'), amount: -1000 },
        { date: D('2025-01-01'), amount: -500 },
      ]),
    ).toBeUndefined();
  });

  it('returns undefined for sub-day spans and empty input', () => {
    expect(calculateXirr([])).toBeUndefined();
    expect(
      calculateXirr([
        { date: D('2024-01-01'), amount: -1000 },
        { date: D('2024-01-01') + 60_000, amount: 1100 },
      ]),
    ).toBeUndefined();
  });

  it('returns a root for multiple sign-change flows', () => {
    const xirr = calculateXirr([
      { date: D('2024-01-01'), amount: -1000 },
      { date: D('2024-02-01'), amount: 1800 },
      { date: D('2024-03-01'), amount: -1200 },
      { date: D('2025-01-01'), amount: 900 },
    ]);
    expect(xirr).toBeDefined();
    expect(Number.isFinite(xirr as number)).toBe(true);
  });

  it('finds a deep-negative root via the bisection fallback', () => {
    const day = 24 * 60 * 60 * 1000;
    const start = D('2024-01-01');
    const xirr = calculateXirr([
      { date: start, amount: -1000 },
      { date: start + 49 * day, amount: -400 },
      { date: start + 176 * day, amount: -2750 },
      { date: start + 365 * day, amount: 591 },
    ]);
    expect(xirr as number).toBeCloseTo(-0.959, 2);
  });

  it('handles total-loss edge (terminal near zero)', () => {
    const xirr = calculateXirr([
      { date: D('2024-01-01'), amount: -1000 },
      { date: D('2025-01-01'), amount: 10 },
    ]);

    expect(xirr).toBeDefined();
    expect(xirr as number).toBeLessThan(-0.98);
  });
});

describe('holding/portfolio XIRR', () => {
  it('includes dividend cash flows', () => {
    const h = holding({
      quantity: 100,
      marketValue: 11000,
      transactions: [
        {
          id: 'b',
          type: TransactionType.BUY,
          date: D('2024-01-01'),
          quantity: 100,
          price: 100,
        },
        {
          id: 'd',
          type: TransactionType.DIVIDEND,
          date: D('2024-07-01'),
          quantity: 100,
          price: 0,
          amount: 500,
        },
      ],
    });

    const xirr = calculateHoldingXirr(h, D('2025-01-01'));
    expect(xirr).toBeDefined();
    // -10000 → +500 mid-year → +11000 at year end ≈ 15.3%
    expect(xirr as number).toBeCloseTo(0.153, 2);
  });

  it('closed holding uses sell proceeds without terminal value', () => {
    const h = holding({
      quantity: 0,
      marketValue: 0,
      transactions: [
        {
          id: 'b',
          type: TransactionType.BUY,
          date: D('2024-01-01'),
          quantity: 10,
          price: 100,
        },
        {
          id: 's',
          type: TransactionType.SELL,
          date: D('2025-01-01'),
          quantity: 10,
          price: 120,
        },
      ],
    });

    const xirr = calculateHoldingXirr(h, D('2025-06-01'));
    expect(xirr as number).toBeCloseTo(0.199, 2);
  });

  it('active holding without live price is not computable', () => {
    const h = holding({
      quantity: 10,
      marketValue: 0,
      transactions: [
        {
          id: 'b',
          type: TransactionType.BUY,
          date: D('2024-01-01'),
          quantity: 10,
          price: 100,
        },
      ],
    });

    expect(calculateHoldingXirr(h, D('2025-01-01'))).toBeUndefined();
    expect(calculatePortfolioXirr([h], D('2025-01-01'))).toBeUndefined();
  });

  it('portfolio younger than 30 days is not reported', () => {
    const young = holding({
      quantity: 10,
      marketValue: 1100,
      transactions: [
        {
          id: 'b',
          type: TransactionType.BUY,
          date: D('2024-12-20'),
          quantity: 10,
          price: 100,
        },
      ],
    });

    expect(calculatePortfolioXirr([young], D('2025-01-01'))).toBeUndefined();
  });

  it('portfolio at exactly 30 days is reported', () => {
    const monthOld = holding({
      quantity: 10,
      marketValue: 1100,
      transactions: [
        {
          id: 'b',
          type: TransactionType.BUY,
          date: D('2024-12-02'),
          quantity: 10,
          price: 100,
        },
      ],
    });

    expect(calculatePortfolioXirr([monthOld], D('2025-01-01'))).toBeDefined();
  });

  it('portfolio with no transactions is not reported', () => {
    expect(
      calculatePortfolioXirr([holding({})], D('2025-01-01')),
    ).toBeUndefined();
  });
});
