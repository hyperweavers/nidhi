import { v4 as uuid } from 'uuid';

import {
  CorporateSection,
  PendingCorporateEvent,
} from '../models/corporate-action';
import { Transaction, TransactionType } from '../models/portfolio';

/** Epoch ms → `yyyy-MM-dd` in Asia/Kolkata (matches dashboard chart dates). */
export function istDateString(epochMs: number): string {
  return new Date(epochMs).toLocaleDateString('en-CA', {
    timeZone: 'Asia/Kolkata',
  });
}

export function todayIstDateString(now: number = Date.now()): string {
  return istDateString(now);
}

/** `yyyy-MM-dd` → epoch ms at IST midnight. */
export function istMidnightEpoch(isoDate: string): number {
  return Date.parse(`${isoDate}T00:00:00+05:30`);
}

/** `yyyy-MM-dd` → `dd/mm/yyyy` (drawer datepicker display format). */
export function isoToDdMmYyyy(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;

  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

/** `dd/mm/yyyy` → epoch ms at IST midnight, or NaN when unparsable. */
export function ddMmYyyyToEpoch(value: string): number {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) return NaN;

  return istMidnightEpoch(`${match[3]}-${match[2]}-${match[1]}`);
}

/** `dd-MM-yyyy` → `yyyy-MM-dd`, or undefined when unparsable. */
export function parseDdMmYyyy(value?: string): string | undefined {
  if (!value) return undefined;
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(value.trim());
  if (!match) return undefined;

  return `${match[3]}-${match[2]}-${match[1]}`;
}

/** Prefer the epoch-Long field; fall back to dd-MM-yyyy strings. */
export function etDateToIso(
  longEpoch?: number,
  ddMmYyyy?: string,
): string | undefined {
  if (longEpoch && longEpoch > 0) return istDateString(longEpoch);

  return parseDdMmYyyy(ddMmYyyy);
}

export function buildCorporateEventKey(
  section: CorporateSection,
  dateKey: string,
  valueKeyPart: string | number,
): string {
  return `${section}:${dateKey}:${valueKeyPart}`;
}

export function expectedDividendAmount(
  event: PendingCorporateEvent,
  eligibleQuantity: number,
): number {
  return eligibleQuantity * (event.dividendPerShare || 0);
}

export function expectedBonusShares(
  event: PendingCorporateEvent,
  eligibleQuantity: number,
): number {
  if (!event.ratioExisting) return 0;

  return Math.floor(
    eligibleQuantity * ((event.ratioOffered || 0) / event.ratioExisting),
  );
}

export function rightsEntitlementShares(
  event: PendingCorporateEvent,
  eligibleQuantity: number,
): number {
  if (!event.ratioExisting) return 0;

  return Math.floor(
    eligibleQuantity * ((event.ratioOffered || 0) / event.ratioExisting),
  );
}

/** Verified hint only (plan D11): face + premium; never authoritative. */
export function rightsIssuePriceHint(
  event: PendingCorporateEvent,
): number | undefined {
  if (
    event.faceValueOffered === undefined ||
    event.rightsPremium === undefined
  ) {
    return undefined;
  }

  return event.faceValueOffered + event.rightsPremium;
}

export interface AppliedTransactionInput {
  /** Epoch ms of the applied transaction (must be ≤ today; enforced by UI/service callers). */
  date: number;
  /** Rights only: RIGHTS_SUBSCRIBE or RIGHTS_SELL (user-chosen outcome). */
  transactionType?: TransactionType;
  quantity: number;
  price: number;
  amount?: number;
  charges?: number;
  eligibleQuantity?: number;
}

/** Build the applied Transaction for a confirmed suggestion. */
export function buildAppliedTransaction(
  event: PendingCorporateEvent,
  input: AppliedTransactionInput,
): Transaction {
  const base: Transaction = {
    id: uuid(),
    type: TransactionType.BUY,
    date: input.date,
    quantity: input.quantity,
    price: input.price,
    charges: input.charges || 0,
    eligibleQuantity: input.eligibleQuantity ?? event.eligibleQuantity,
    exDate: event.exDate ? istMidnightEpoch(event.exDate) : undefined,
    recordDate: event.recordDate
      ? istMidnightEpoch(event.recordDate)
      : undefined,
    source: event.source,
    sourceEventId: event.key,
  };

  switch (event.section) {
    case 'dividend':
      return {
        ...base,
        type: TransactionType.DIVIDEND,
        announcedPerShare: event.dividendPerShare,
        amount:
          input.amount ??
          (input.eligibleQuantity ?? event.eligibleQuantity ?? input.quantity) *
            input.price,
      };
    case 'bonus':
      return {
        ...base,
        type: TransactionType.BONUS,
        price: 0,
        ratioFrom: event.ratioExisting,
        ratioTo: event.ratioOffered,
      };
    case 'split':
      return {
        ...base,
        type: TransactionType.SPLIT,
        quantity: 0,
        price: 0,
        ratioFrom: event.oldFaceValue,
        ratioTo: event.newFaceValue,
      };
    case 'rights':
      return {
        ...base,
        type:
          input.transactionType === TransactionType.RIGHTS_SELL
            ? TransactionType.RIGHTS_SELL
            : TransactionType.RIGHTS_SUBSCRIBE,
        ...(input.amount !== undefined ? { amount: input.amount } : {}),
      };
    default:
      return base;
  }
}
