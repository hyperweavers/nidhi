import { Transaction, TransactionType } from '../models/portfolio';
import {
  calculateHoldingState,
  calculateHoldingStateAtDate,
  eventCashInRange,
  transactionCashFlow,
} from './transaction.utils';

function tx(
  partial: Partial<Transaction> & Pick<Transaction, 'type' | 'date'>,
): Transaction {
  return {
    id: partial.id ?? 't1',
    quantity: 0,
    price: 0,
    ...partial,
  };
}

const DAY = 24 * 60 * 60 * 1000;
const D = (ymd: string): number => new Date(`${ymd}T00:00:00+05:30`).getTime();

describe('transaction.utils', () => {
  describe('legacy buy/sell replay (must match previous sum behaviour)', () => {
    it('computes quantity and investment for buys and sells', () => {
      const state = calculateHoldingState([
        tx({
          type: TransactionType.BUY,
          date: D('2024-01-01'),
          quantity: 10,
          price: 100,
          charges: 5,
        }),
        tx({
          type: TransactionType.BUY,
          date: D('2024-02-01'),
          quantity: 10,
          price: 110,
        }),
        tx({
          type: TransactionType.SELL,
          date: D('2024-03-01'),
          quantity: 5,
          price: 200,
          charges: 10,
        }),
      ]);

      expect(state.quantity).toBe(15);
      // Legacy investment formula (plan §9): sell reduces by gross + charges.
      expect(state.investment).toBe(1005 + 1100 - (1000 + 10));
    });

    it('respects the as-of date boundary', () => {
      const state = calculateHoldingStateAtDate(
        [
          tx({
            type: TransactionType.BUY,
            date: D('2024-01-01'),
            quantity: 10,
            price: 100,
          }),
          tx({
            type: TransactionType.BUY,
            date: D('2024-06-01'),
            quantity: 10,
            price: 100,
          }),
        ],
        D('2024-03-01'),
      );

      expect(state.quantity).toBe(10);
    });
  });

  describe('event replay', () => {
    it('dividend does not change quantity or investment', () => {
      const state = calculateHoldingState([
        tx({
          type: TransactionType.BUY,
          date: D('2024-01-01'),
          quantity: 200,
          price: 100,
        }),
        tx({
          type: TransactionType.DIVIDEND,
          date: D('2024-06-01'),
          quantity: 200,
          price: 5,
          amount: 950,
        }),
      ]);

      expect(state).toEqual({ quantity: 200, investment: 20000 });
    });

    it('bonus adds free shares, investment unchanged', () => {
      const state = calculateHoldingState([
        tx({
          type: TransactionType.BUY,
          date: D('2024-01-01'),
          quantity: 200,
          price: 100,
        }),
        tx({
          type: TransactionType.BONUS,
          date: D('2024-06-01'),
          quantity: 100,
          price: 0,
        }),
      ]);

      expect(state).toEqual({ quantity: 300, investment: 20000 });
    });

    it('split multiplies quantity held at that date (chronological)', () => {
      const state = calculateHoldingState([
        tx({
          type: TransactionType.BUY,
          date: D('2024-01-01'),
          quantity: 10,
          price: 500,
        }),
        // 1 -> 5 split: ratioFrom = old face 10, ratioTo = new face 2
        tx({
          type: TransactionType.SPLIT,
          date: D('2024-06-01'),
          quantity: 0,
          price: 0,
          ratioFrom: 10,
          ratioTo: 2,
        }),
        tx({
          type: TransactionType.BUY,
          date: D('2024-07-01'),
          quantity: 10,
          price: 100,
        }),
      ]);

      // 10 pre-split become 50, then +10 bought after split = 60 (not 100)
      expect(state.quantity).toBe(60);
      expect(state.investment).toBe(5000 + 1000);
    });

    it('rights subscribe adds shares+cost; rights sell changes neither', () => {
      const subscribed = calculateHoldingState([
        tx({
          type: TransactionType.BUY,
          date: D('2024-01-01'),
          quantity: 150,
          price: 100,
        }),
        tx({
          type: TransactionType.RIGHTS_SUBSCRIBE,
          date: D('2024-06-01'),
          quantity: 10,
          price: 80,
        }),
      ]);
      expect(subscribed).toEqual({ quantity: 160, investment: 15000 + 800 });

      const sold = calculateHoldingState([
        tx({
          type: TransactionType.BUY,
          date: D('2024-01-01'),
          quantity: 150,
          price: 100,
        }),
        tx({
          type: TransactionType.RIGHTS_SELL,
          date: D('2024-06-01'),
          quantity: 10,
          price: 20,
        }),
      ]);
      expect(sold).toEqual({ quantity: 150, investment: 15000 });
    });

    it('merger out removes carried investment, merger in adds synthetic cost', () => {
      const outState = calculateHoldingState([
        tx({
          type: TransactionType.BUY,
          date: D('2024-01-01'),
          quantity: 100,
          price: 500,
        }),
        tx({
          type: TransactionType.MERGER_OUT,
          date: D('2025-01-01'),
          quantity: 100,
          price: 0,
          amount: 2000,
          carriedInvestment: 50000,
        }),
      ]);
      expect(outState).toEqual({ quantity: 0, investment: 0 });

      const inState = calculateHoldingState([
        tx({
          type: TransactionType.MERGER_IN,
          date: D('2025-01-01'),
          quantity: 70,
          price: 48000 / 70,
        }),
      ]);
      expect(inState.investment).toBeCloseTo(48000);
      expect(inState.quantity).toBe(70);
    });

    it('write-off removes proportional investment', () => {
      const state = calculateHoldingState([
        tx({
          type: TransactionType.BUY,
          date: D('2024-01-01'),
          quantity: 100,
          price: 10,
        }),
        tx({
          type: TransactionType.DELISTING_WRITEOFF,
          date: D('2025-01-01'),
          quantity: 100,
          price: 0,
        }),
      ]);
      expect(state).toEqual({ quantity: 0, investment: 0 });
    });
  });

  describe('transactionCashFlow', () => {
    it('maps each type to investor cash (sweep model)', () => {
      expect(
        transactionCashFlow(
          tx({
            type: TransactionType.BUY,
            date: D('2024-01-01'),
            quantity: 10,
            price: 100,
            charges: 5,
          }),
        ),
      ).toBe(-1005);
      expect(
        transactionCashFlow(
          tx({
            type: TransactionType.SELL,
            date: D('2024-01-01'),
            quantity: 10,
            price: 100,
            charges: 5,
          }),
        ),
      ).toBe(995);
      expect(
        transactionCashFlow(
          tx({
            type: TransactionType.DIVIDEND,
            date: D('2024-01-01'),
            quantity: 200,
            price: 5,
            amount: 950,
          }),
        ),
      ).toBe(950);
      expect(
        transactionCashFlow(
          tx({
            type: TransactionType.DIVIDEND,
            date: D('2024-01-01'),
            quantity: 200,
            price: 5,
          }),
        ),
      ).toBe(1000);
      expect(
        transactionCashFlow(
          tx({
            type: TransactionType.DIVIDEND,
            date: D('2024-01-01'),
            quantity: 999,
            eligibleQuantity: 100,
            price: 5,
          }),
        ),
      ).toBe(500);
      expect(
        transactionCashFlow(
          tx({
            type: TransactionType.BONUS,
            date: D('2024-01-01'),
            quantity: 100,
            price: 0,
          }),
        ),
      ).toBe(0);
      expect(
        transactionCashFlow(
          tx({
            type: TransactionType.RIGHTS_SUBSCRIBE,
            date: D('2024-01-01'),
            quantity: 10,
            price: 80,
          }),
        ),
      ).toBe(-800);
      expect(
        transactionCashFlow(
          tx({
            type: TransactionType.RIGHTS_SELL,
            date: D('2024-01-01'),
            quantity: 10,
            price: 20,
          }),
        ),
      ).toBe(200);
      expect(
        transactionCashFlow(
          tx({
            type: TransactionType.BUYBACK,
            date: D('2024-01-01'),
            quantity: 40,
            price: 600,
          }),
        ),
      ).toBe(24000);
      expect(
        transactionCashFlow(
          tx({
            type: TransactionType.MERGER_OUT,
            date: D('2024-01-01'),
            quantity: 100,
            price: 0,
            amount: 2000,
          }),
        ),
      ).toBe(2000);
      expect(
        transactionCashFlow(
          tx({
            type: TransactionType.MERGER_IN,
            date: D('2024-01-01'),
            quantity: 70,
            price: 685,
          }),
        ),
      ).toBe(0);
    });
  });

  it('split without ratios leaves quantity unchanged (factor 1)', () => {
    const state = calculateHoldingState([
      tx({
        type: TransactionType.BUY,
        date: D('2024-01-01'),
        quantity: 10,
        price: 100,
      }),
      tx({
        type: TransactionType.SPLIT,
        date: D('2024-06-01'),
        quantity: 0,
        price: 0,
      }),
    ]);
    expect(state.quantity).toBe(10);
  });

  it('unknown legacy types behave like sells', () => {
    const legacy = tx({
      type: 'LEGACY' as TransactionType,
      date: D('2024-01-01'),
      quantity: 2,
      price: 50,
      charges: 5,
    });
    expect(transactionCashFlow(legacy)).toBe(95);
    expect(calculateHoldingState([legacy]).quantity).toBe(-2);
  });

  it('cash-flow fallbacks: sell amount override, merger-out without amount, rights paid amount', () => {
    expect(
      transactionCashFlow(
        tx({
          type: TransactionType.SELL,
          date: D('2024-01-01'),
          quantity: 10,
          price: 100,
          amount: 900,
        }),
      ),
    ).toBe(900);
    expect(
      transactionCashFlow(
        tx({
          type: TransactionType.MERGER_OUT,
          date: D('2024-01-01'),
          quantity: 10,
          price: 0,
        }),
      ),
    ).toBe(0);
    expect(
      transactionCashFlow(
        tx({
          type: TransactionType.RIGHTS_SUBSCRIBE,
          date: D('2024-01-01'),
          quantity: 10,
          price: 100,
          amount: 250,
        }),
      ),
    ).toBe(-250);
  });

  it('replay fallbacks: merger-out without carried snapshot, write-off on empty holding', () => {
    const merged = calculateHoldingState([
      tx({
        type: TransactionType.BUY,
        date: D('2024-01-01'),
        quantity: 10,
        price: 100,
      }),
      tx({
        type: TransactionType.MERGER_OUT,
        date: D('2024-06-01'),
        quantity: 10,
        price: 0,
      }),
    ]);
    expect(merged).toEqual({ quantity: 0, investment: 1000 });

    const writtenOff = calculateHoldingState([
      tx({
        type: TransactionType.DELISTING_WRITEOFF,
        date: D('2024-06-01'),
        quantity: 5,
        price: 0,
      }),
    ]);
    expect(writtenOff.quantity).toBe(-5);
    expect(writtenOff.investment).toBe(0);
  });

  describe('eventCashInRange', () => {
    it('sums dividend cash in (from, to]', () => {
      const txns = [
        tx({
          id: 'd1',
          type: TransactionType.DIVIDEND,
          date: D('2024-06-01'),
          quantity: 100,
          price: 10,
        }),
        tx({
          id: 'd2',
          type: TransactionType.DIVIDEND,
          date: D('2024-12-01'),
          quantity: 100,
          price: 5,
          amount: 450,
        }),
      ];
      expect(
        eventCashInRange(txns, D('2024-01-01'), D('2024-06-01'), [
          TransactionType.DIVIDEND,
        ]),
      ).toBe(1000);
      expect(
        eventCashInRange(txns, D('2024-06-01'), D('2024-12-31') + DAY - 1, [
          TransactionType.DIVIDEND,
        ]),
      ).toBe(450);
      expect(
        eventCashInRange(txns, D('2024-01-01'), D('2024-03-01'), [
          TransactionType.DIVIDEND,
        ]),
      ).toBe(0);
    });
  });
});
