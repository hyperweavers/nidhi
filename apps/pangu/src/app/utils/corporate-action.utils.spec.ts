import { PendingCorporateEvent } from '../models/corporate-action';
import { TransactionType } from '../models/portfolio';
import {
  buildAppliedTransaction,
  buildCorporateEventKey,
  ddMmYyyyToEpoch,
  etDateToIso,
  expectedBonusShares,
  expectedDividendAmount,
  isoToDdMmYyyy,
  istDateString,
  istMidnightEpoch,
  parseDdMmYyyy,
  rightsEntitlementShares,
  rightsIssuePriceHint,
  todayIstDateString,
} from './corporate-action.utils';

function event(partial: Partial<PendingCorporateEvent>): PendingCorporateEvent {
  return {
    key: 'k1',
    source: 'et',
    section: 'dividend',
    status: 'pending',
    firstSeenAt: 0,
    ...partial,
  };
}

describe('corporate-action.utils', () => {
  it('converts IST epochs to yyyy-MM-dd and back', () => {
    const epoch = istMidnightEpoch('2026-11-12');
    expect(istDateString(epoch)).toBe('2026-11-12');
    expect(todayIstDateString(epoch)).toBe('2026-11-12');
  });

  it('parses dd-MM-yyyy and rejects garbage', () => {
    expect(parseDdMmYyyy('12-11-2026')).toBe('2026-11-12');
    expect(parseDdMmYyyy('2026-11-12')).toBeUndefined();
    expect(parseDdMmYyyy('-')).toBeUndefined();
    expect(parseDdMmYyyy(undefined)).toBeUndefined();
    expect(parseDdMmYyyy('')).toBeUndefined();
  });

  it('iso/ddmm conversions handle invalid input', () => {
    expect(isoToDdMmYyyy('garbage')).toBe('garbage');
    expect(isoToDdMmYyyy('2026-11-12')).toBe('12/11/2026');
    expect(ddMmYyyyToEpoch('2026-11-12')).toBeNaN();
    expect(ddMmYyyyToEpoch('12/11/2026')).toBe(istMidnightEpoch('2026-11-12'));
  });

  it('etDateToIso prefers Long epochs and falls back to strings', () => {
    expect(etDateToIso(istMidnightEpoch('2026-11-12'), '01-01-2020')).toBe(
      '2026-11-12',
    );
    expect(etDateToIso(0, '12-11-2026')).toBe('2026-11-12');
    expect(etDateToIso(undefined, undefined)).toBeUndefined();
  });

  it('builds deterministic dedupe keys', () => {
    expect(buildCorporateEventKey('dividend', '2026-11-12', 19)).toBe(
      'dividend:2026-11-12:19',
    );
  });

  it('computes expected amounts with zero-ratio guards', () => {
    const dividend = event({ section: 'dividend', dividendPerShare: 19 });
    expect(expectedDividendAmount(dividend, 200)).toBe(3800);

    const bonus = event({
      section: 'bonus',
      ratioExisting: 1,
      ratioOffered: 1,
    });
    expect(expectedBonusShares(bonus, 200)).toBe(200);
    expect(
      expectedBonusShares(event({ section: 'bonus', ratioExisting: 0 }), 200),
    ).toBe(0);

    const rights = event({
      section: 'rights',
      ratioExisting: 15,
      ratioOffered: 1,
    });
    expect(rightsEntitlementShares(rights, 150)).toBe(10);
    expect(
      rightsEntitlementShares(
        event({ section: 'rights', ratioExisting: 0 }),
        150,
      ),
    ).toBe(0);
  });

  it('expected shares are zero when offered ratio is missing', () => {
    expect(
      expectedBonusShares(event({ section: 'bonus', ratioExisting: 1 }), 100),
    ).toBe(0);
    expect(
      rightsEntitlementShares(
        event({ section: 'rights', ratioExisting: 15 }),
        150,
      ),
    ).toBe(0);
  });

  it('rights issue price hint sums face + premium only when both present', () => {
    expect(
      rightsIssuePriceHint(
        event({ section: 'rights', faceValueOffered: 10, rightsPremium: 1247 }),
      ),
    ).toBe(1257);
    expect(
      rightsIssuePriceHint(event({ section: 'rights', faceValueOffered: 10 })),
    ).toBeUndefined();
  });

  describe('buildAppliedTransaction', () => {
    const date = istMidnightEpoch('2026-11-12');

    it('dividend: amount defaults to eligible × per-share, explicit amount wins', () => {
      const e = event({
        section: 'dividend',
        exDate: '2026-11-12',
        dividendPerShare: 19,
        eligibleQuantity: 200,
      });
      const derived = buildAppliedTransaction(e, {
        date,
        quantity: 200,
        price: 19,
      });
      expect(derived.type).toBe(TransactionType.DIVIDEND);
      expect(derived.amount).toBe(3800);
      expect(derived.sourceEventId).toBe('k1');

      const explicit = buildAppliedTransaction(e, {
        date,
        quantity: 200,
        price: 19,
        amount: 3700,
      });
      expect(explicit.amount).toBe(3700);
    });

    it('bonus: price forced to 0 with ratios stored', () => {
      const txn = buildAppliedTransaction(
        event({ section: 'bonus', ratioExisting: 1, ratioOffered: 1 }),
        { date, quantity: 100, price: 999 },
      );
      expect(txn.type).toBe(TransactionType.BONUS);
      expect(txn.price).toBe(0);
      expect(txn.ratioFrom).toBe(1);
      expect(txn.ratioTo).toBe(1);
    });

    it('split: quantity 0 with face-value ratios', () => {
      const txn = buildAppliedTransaction(
        event({ section: 'split', oldFaceValue: 10, newFaceValue: 2 }),
        { date, quantity: 50, price: 100 },
      );
      expect(txn.type).toBe(TransactionType.SPLIT);
      expect(txn.quantity).toBe(0);
      expect(txn.price).toBe(0);
      expect(txn.ratioFrom).toBe(10);
      expect(txn.ratioTo).toBe(2);
    });

    it('unknown section falls back to the base transaction', () => {
      const txn = buildAppliedTransaction(
        event({ section: 'unknown' as never }),
        { date, quantity: 1, price: 1 },
      );
      expect(txn.type).toBe(TransactionType.BUY);
    });

    it('rights: subscribe by default, sell when requested (amount carried)', () => {
      const e = event({
        section: 'rights',
        faceValueOffered: 10,
        rightsPremium: 1247,
      });
      const sub = buildAppliedTransaction(e, {
        date,
        quantity: 10,
        price: 1257,
        transactionType: TransactionType.RIGHTS_SUBSCRIBE,
      });
      expect(sub.type).toBe(TransactionType.RIGHTS_SUBSCRIBE);

      const sell = buildAppliedTransaction(e, {
        date,
        quantity: 10,
        price: 20,
        amount: 195,
        transactionType: TransactionType.RIGHTS_SELL,
      });
      expect(sell.type).toBe(TransactionType.RIGHTS_SELL);
      expect(sell.amount).toBe(195);

      const sellNoAmount = buildAppliedTransaction(e, {
        date,
        quantity: 5,
        price: 20,
        transactionType: TransactionType.RIGHTS_SELL,
      });
      expect(sellNoAmount.amount).toBeUndefined();
    });
  });
});
