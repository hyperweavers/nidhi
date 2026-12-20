// ET_Stats corporate-action rows (verified live 2026-12-15; see plan §3A).
// Spellings are exact — note `ratioOfferred` (bonusnew) vs `ratioOffering` (rightnew).

export interface EtCorporatePageSummary {
  totalRecords: number;
  totalpages: number;
  pagesize: number;
  pageno: number;
}

export interface EtCorporatePage<T> {
  searchresult: T[];
  pagesummary: EtCorporatePageSummary;
}

export interface EtDividendRow {
  companyId: string;
  value: number; // ₹ per share
  dividendType: string;
  percent: number;
  xdDateStr: string; // dd-MM-yyyy (ex-dividend date)
  xdDateLong: number; // epoch ms, IST midnight
  announcementDateStr: string;
  announcementDateLong: number;
  companyName?: string;
  companyShortName?: string;
}

export interface EtBonusRow {
  companyId: string;
  dateOfAnnouncementStr: string;
  recordDateStr: string;
  xbDateStr: string; // ex-bonus date
  ratioExisting: number;
  ratioOfferred: number;
  recordDateLong?: number;
  xbDateLong?: number;
  dateOfAnnouncementLong?: number;
  companyName?: string;
  companyShortName?: string;
}

export interface EtSplitRow {
  companyId: string;
  oldFaceValue: number;
  newFaceValue: number;
  dateOfAnnouncementStr: string;
  recordDateStr: string;
  xsDateStr: string; // ex-split date
  recordDateLong?: number;
  xsDateLong?: number;
  dateOfAnnouncementLong?: number;
  companyName?: string;
  companyShortName?: string;
}

export interface EtRightsRow {
  companyId: string;
  dateOfAnnouncementStr: string;
  recordDateStr: string;
  xrDateStr: string; // ex-rights date
  ratioExisting: number;
  ratioOffering: number;
  faceValueExistingInstrument: number;
  faceValueOfferedInstrument: number;
  rightsPremium: number;
  recordDateLong?: number;
  xrDateLong?: number;
  dateOfAnnouncementLong?: number;
  companyName?: string;
  companyShortName?: string;
}

export interface EtCorporateActions {
  dividend: EtDividendRow[];
  bonus: EtBonusRow[];
  split: EtSplitRow[];
  rights: EtRightsRow[];
}
