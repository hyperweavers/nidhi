import { CorporateSection, PendingCorporateEvent } from './corporate-action';
import { AdvanceDecline, Change } from './market';
import { Stock } from './stock';

export interface Portfolio {
  holdings: Holding[];
  investment: number;
  marketValue: number;
  dayProfitLoss: Change;
  totalProfitLoss: Change;
  dayAdvance: AdvanceDecline;
  dayDecline: AdvanceDecline;
  totalAdvance: AdvanceDecline;
  totalDecline: AdvanceDecline;
  /** Lifetime XIRR (fraction, e.g. 0.329 = 32.9%/yr); undefined when not computable. */
  xirr?: number;
}

export interface Holding extends Stock {
  transactions: Transaction[];
  quantity?: number;
  averagePrice?: number;
  investment?: number;
  marketValue?: number;
  totalProfitLoss?: Change;
  /** Lifetime XIRR for this holding (fraction); undefined when not computable. */
  xirr?: number;
  /** Trailing-5Y (or since-first-buy-in-window) TWRR (fraction); undefined when not computable. */
  twrr?: number;
  /** Unconfirmed corporate-action suggestions (never counted in totals). */
  pendingCorporateEvents?: PendingCorporateEvent[];
  /** Epoch ms of last corporate-action sync for this holding. */
  lastCorporateSyncAt?: number;
}

export interface Transaction {
  id: string; // Database UUID
  type: TransactionType;
  date: number;
  quantity: number;
  price: number;
  charges?: number;
  /** Authoritative total cash when it differs from qty×price±charges (dividend net received, merger cash). */
  amount?: number;
  /** Shares eligible for an event (dividend/bonus/rights), informational. */
  eligibleQuantity?: number;
  /**
   * Bonus: ratioFrom = existing shares, ratioTo = offered shares.
   * Split: ratioFrom = old face value, ratioTo = new face value
   * (share-count multiplier is ratioFrom / ratioTo).
   */
  ratioFrom?: number;
  ratioTo?: number;
  /** IST-midnight epochs for audit (ex-date / record date of an event). */
  recordDate?: number;
  exDate?: number;
  /** Announced ₹/share before any user correction (dividend). */
  announcedPerShare?: number;
  source?: 'manual' | 'et' | 'mc';
  /** PendingCorporateEvent.key this transaction was applied from (dedupe). */
  sourceEventId?: string;
  /** Links MERGER_OUT / MERGER_IN legs. */
  groupId?: string;
  /** MERGER_OUT only: investment snapshot carried into the new holding. */
  carriedInvestment?: number;
  note?: string;
}

export enum TransactionType {
  BUY = 'BUY',
  SELL = 'SELL',
  DIVIDEND = 'DIVIDEND',
  BONUS = 'BONUS',
  SPLIT = 'SPLIT',
  RIGHTS_SUBSCRIBE = 'RIGHTS_SUBSCRIBE',
  RIGHTS_SELL = 'RIGHTS_SELL',
  BUYBACK = 'BUYBACK',
  MERGER_IN = 'MERGER_IN',
  MERGER_OUT = 'MERGER_OUT',
  DELISTING_EXIT = 'DELISTING_EXIT',
  DELISTING_WRITEOFF = 'DELISTING_WRITEOFF',
}

export type { CorporateSection };

export interface TransactionEditContext {
  transaction: Transaction;
  holdingId: string;
  holdingName: string;
}
