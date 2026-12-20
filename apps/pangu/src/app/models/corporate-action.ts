export type CorporateSection = 'dividend' | 'bonus' | 'split' | 'rights';

export type PendingEventStatus =
  'upcoming' | 'pending' | 'rejected' | 'applied';

/**
 * Normalized corporate-action suggestion built by an API adapter
 * (ET Stats or Moneycontrol). Stored on the holding until the user
 * applies/rejects it; never counted in totals while pending.
 * Dates are IST `yyyy-MM-dd` strings.
 */
export interface PendingCorporateEvent {
  /** Deterministic dedupe key (see CorporateActionService.buildKey). */
  key: string;
  holdingIsin?: string;
  /** ET companyId (source 'et') or Moneycontrol scId (source 'mc'). */
  vendorId?: string;
  source: 'et' | 'mc';
  section: CorporateSection;
  announceDate?: string;
  exDate?: string;
  recordDate?: string;
  /** Dividend only: announced ₹/share. */
  dividendPerShare?: number;
  dividendType?: string;
  /** Bonus/Rights: new shares offered per existing shares held. */
  ratioExisting?: number;
  ratioOffered?: number;
  /** Split only: factor = oldFaceValue / newFaceValue. */
  oldFaceValue?: number;
  newFaceValue?: number;
  /** Rights only: offered-instrument face value + premium (hint; see plan D11). */
  faceValueOffered?: number;
  rightsPremium?: number;
  /** Shares held on the eligibility date at build time (pre-fill only; UI recomputes/editable). */
  eligibleQuantity?: number;
  status: PendingEventStatus;
  appliedTransactionId?: string;
  firstSeenAt: number;
}
