import { Transaction, TransactionType } from '../models/portfolio';

export interface HoldingState {
  quantity: number;
  investment: number;
}

/**
 * Cash amount (positive = money received by the investor) for one
 * applied transaction. BONUS/SPLIT/merger conversion legs move no
 * external money; everything else follows the sweep assumption
 * (plan D5): buys/rights-subscriptions are money out on their date,
 * sells/dividends/buyback proceeds are money back on their date.
 */
export function transactionCashFlow(transaction: Transaction): number {
  const charges = transaction.charges || 0;
  const gross = transaction.quantity * transaction.price;

  switch (transaction.type) {
    case TransactionType.BUY:
      return -(gross + charges);
    case TransactionType.RIGHTS_SUBSCRIBE:
      // `amount` (total actually paid, e.g. part-payment) is authoritative when set.
      return -(transaction.amount ?? gross + charges);
    case TransactionType.SELL:
    case TransactionType.BUYBACK:
    case TransactionType.DELISTING_EXIT:
      return transaction.amount ?? gross - charges;
    case TransactionType.DIVIDEND:
    case TransactionType.RIGHTS_SELL:
      return (
        transaction.amount ??
        (transaction.eligibleQuantity ?? transaction.quantity) *
          transaction.price -
          charges
      );
    case TransactionType.MERGER_OUT:
      return transaction.amount ?? 0;
    case TransactionType.MERGER_IN:
    case TransactionType.BONUS:
    case TransactionType.SPLIT:
    case TransactionType.DELISTING_WRITEOFF:
      return 0;
    default:
      // Legacy fallback: unknown types behaved like a sell.
      return gross - charges;
  }
}

/** Split share-count multiplier. Convention: ratioFrom = old face value, ratioTo = new face value. */
export function splitFactor(transaction: Transaction): number {
  if (
    transaction.ratioFrom &&
    transaction.ratioFrom > 0 &&
    transaction.ratioTo &&
    transaction.ratioTo > 0
  ) {
    return transaction.ratioFrom / transaction.ratioTo;
  }

  return 1;
}

/**
 * Chronological replay of a holding's transactions up to (and
 * including) `dateTimestamp`. Transactions are applied in date order
 * because SPLIT multiplies the quantity held at that moment.
 */
export function calculateHoldingStateAtDate(
  transactions: Transaction[] | undefined,
  dateTimestamp: number,
): HoldingState {
  let quantity = 0;
  let investment = 0;

  const ordered = [...(transactions ?? [])]
    .filter((t) => t.date <= dateTimestamp)
    .sort((a, b) => a.date - b.date);

  for (const t of ordered) {
    const charges = t.charges || 0;
    const gross = t.quantity * t.price;

    switch (t.type) {
      case TransactionType.BUY:
        quantity += t.quantity;
        investment += gross + charges;
        break;
      case TransactionType.RIGHTS_SUBSCRIBE:
        quantity += t.quantity;
        investment += t.amount ?? gross + charges;
        break;
      case TransactionType.SELL:
      case TransactionType.BUYBACK:
      case TransactionType.DELISTING_EXIT:
        quantity -= t.quantity;
        // Legacy investment formula preserved byte-identical (plan §9):
        // sells reduced investment by gross + charges. (Cash-flow/XIRR
        // uses actual proceeds gross − charges — see transactionCashFlow.)
        investment -= gross + charges;
        break;
      case TransactionType.BONUS:
        quantity += t.quantity;
        break;
      case TransactionType.SPLIT:
        quantity *= splitFactor(t);
        break;
      case TransactionType.MERGER_OUT: {
        const carried = t.carriedInvestment ?? gross + charges;
        quantity -= t.quantity;
        investment -= carried;
        break;
      }
      case TransactionType.MERGER_IN:
        quantity += t.quantity;
        investment += gross;
        break;
      case TransactionType.DELISTING_WRITEOFF: {
        const removed = quantity > 0 ? investment * (t.quantity / quantity) : 0;
        quantity -= t.quantity;
        investment -= removed;
        break;
      }
      case TransactionType.DIVIDEND:
      case TransactionType.RIGHTS_SELL:
        break;
      default:
        quantity -= t.quantity;
        investment -= gross + charges;
        break;
    }
  }

  return { quantity, investment };
}

export function calculateHoldingState(
  transactions: Transaction[] | undefined,
): HoldingState {
  return calculateHoldingStateAtDate(transactions, Number.POSITIVE_INFINITY);
}

/** Sum of investor cash flows from event types in `(fromExclusive, toInclusive]`. */
export function eventCashInRange(
  transactions: Transaction[] | undefined,
  fromExclusive: number,
  toInclusive: number,
  types: TransactionType[],
): number {
  return (transactions ?? [])
    .filter(
      (t) =>
        types.includes(t.type) &&
        t.date > fromExclusive &&
        t.date <= toInclusive,
    )
    .reduce((sum, t) => sum + transactionCashFlow(t), 0);
}
