import { AdvanceDecline, Change } from './market';

export interface Kpi {
  cards: KpiCard[];
}

export interface KpiCardSection {
  label: string;
  value?: number;
  change?: Change;
  advance?: AdvanceDecline;
  decline?: AdvanceDecline;
  routeLink?: string;
}

export interface KpiCard {
  id: string;
  title: string;
  subtitle?: string;
  value?: number;
  change?: Change;
  advance?: AdvanceDecline;
  decline?: AdvanceDecline;
  routeLink?: string;
  /** Exchange code (nse/bse) shown as a chip on index cards. */
  exchange?: string;
  /** Invested amount shown on the merged portfolio card. */
  investment?: number;
  /** Sections inside the merged portfolio mega-card. */
  sections?: KpiCardSection[];
}
