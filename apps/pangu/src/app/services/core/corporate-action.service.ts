import { Injectable, inject } from '@angular/core';
import { LOGGER } from '@nidhi/shared-logger';
import { firstValueFrom, take } from 'rxjs';

import {
  PendingCorporateEvent,
  PendingEventStatus,
} from '../../models/corporate-action';
import { Holding, Transaction } from '../../models/portfolio';
import {
  EtBonusRow,
  EtCorporateActions,
  EtRightsRow,
} from '../../models/vendor/et-corporate';
import {
  buildCorporateEventKey,
  etDateToIso,
  istMidnightEpoch,
  todayIstDateString,
} from '../../utils/corporate-action.utils';
import { calculateHoldingStateAtDate } from '../../utils/transaction.utils';
import { MarketService } from './market.service';
import { StorageService } from './storage.service';

const SYNC_TTL_MS = 12 * 60 * 60 * 1000;

/**
 * Routine corporate-action sync (ET Stats, plan Phase A).
 * Fetches last-1y + upcoming events for held companies in one
 * batched call per type, builds *suggestions* (never applies
 * silently), and merges them into each holding's pending list.
 */
@Injectable({ providedIn: 'root' })
export class CorporateActionService {
  private readonly marketService = inject(MarketService);
  private readonly storageService = inject(StorageService);
  private readonly logger = inject(LOGGER);

  private syncing = false;

  constructor() {
    this.storageService.stocks$.subscribe((holdings) => {
      if (this.syncing) return;

      const stale = holdings.filter(
        (h) =>
          h.vendorCode?.etm?.primary &&
          (!h.lastCorporateSyncAt ||
            Date.now() - h.lastCorporateSyncAt >= SYNC_TTL_MS),
      );

      if (stale.length) {
        void this.syncHoldings(stale);
      }
    });
  }

  /** Manual re-check (Transactions page button / global refresh). */
  public async refreshNow(): Promise<void> {
    const holdings = await firstValueFrom(
      this.storageService.stocks$.pipe(take(1)),
    );
    await this.syncHoldings(holdings.filter((h) => h.vendorCode?.etm?.primary));
  }

  public async syncHoldings(holdings: Holding[]): Promise<void> {
    if (this.syncing || !holdings.length) return;
    this.syncing = true;

    try {
      const ids = [
        ...new Set(
          holdings
            .map((h) => h.vendorCode?.etm?.primary)
            .filter(Boolean) as string[],
        ),
      ];

      if (!ids.length) return;

      let actions: EtCorporateActions | undefined;
      try {
        actions = await this.marketService.getCorporateActions(ids).toPromise();
      } catch (error) {
        this.logger.error(`Corporate action sync failed: ${error}`);
        return;
      }

      if (!actions) return;

      const now = Date.now();
      for (const holding of holdings) {
        const etmId = holding.vendorCode?.etm?.primary;
        if (!etmId || !holding.id) continue;

        const merged = this.mergePending(
          holding,
          this.buildCandidates(holding, etmId, actions, now),
        );
        await this.storageService.setPendingCorporateEvents(
          holding.id,
          merged,
          now,
        );
      }
    } finally {
      this.syncing = false;
    }
  }

  public async applyEvent(
    holdingId: string,
    eventKey: string,
    transaction: Transaction,
  ): Promise<void> {
    await this.storageService.applyPendingCorporateEvent(
      holdingId,
      eventKey,
      transaction,
    );
    this.marketService.refresh();
  }

  public async rejectEvent(holdingId: string, eventKey: string): Promise<void> {
    await this.storageService.updatePendingEventStatus(
      holdingId,
      eventKey,
      'rejected',
    );
  }

  private mergePending(
    holding: Holding,
    candidates: PendingCorporateEvent[],
  ): PendingCorporateEvent[] {
    const today = todayIstDateString();
    const existing = holding.pendingCorporateEvents ?? [];
    const appliedKeys = new Set(
      (holding.transactions ?? [])
        .map((t) => t.sourceEventId)
        .filter(Boolean) as string[],
    );
    const byKey = new Map(existing.map((e) => [e.key, e]));

    // Promote upcoming suggestions whose gate date has passed.
    for (const event of byKey.values()) {
      if (event.status === 'upcoming' && this.isApplyReady(event, today)) {
        event.status = 'pending';
      }
    }

    for (const candidate of candidates) {
      if (appliedKeys.has(candidate.key) || byKey.has(candidate.key)) {
        continue;
      }
      byKey.set(candidate.key, candidate);
    }

    return [...byKey.values()];
  }

  private isApplyReady(
    event: Pick<
      PendingCorporateEvent,
      'section' | 'exDate' | 'recordDate' | 'dividendPerShare'
    >,
    today: string,
  ): boolean {
    const gateDate = event.exDate ?? event.recordDate;
    if (!gateDate || gateDate > today) return false;
    if (event.section === 'dividend') return (event.dividendPerShare || 0) > 0;

    return true;
  }

  private statusFor(
    event: Pick<
      PendingCorporateEvent,
      'section' | 'exDate' | 'recordDate' | 'dividendPerShare'
    >,
  ): PendingEventStatus {
    return this.isApplyReady(event, todayIstDateString())
      ? 'pending'
      : 'upcoming';
  }

  private eligibleAt(
    holding: Holding,
    isoDate?: string,
    exclusive = false,
  ): number {
    if (!isoDate) return 0;
    const epoch = istMidnightEpoch(isoDate);
    const state = calculateHoldingStateAtDate(
      holding.transactions,
      exclusive ? epoch - 1 : epoch,
    );

    return state.quantity;
  }

  private buildCandidates(
    holding: Holding,
    etmId: string,
    actions: EtCorporateActions,
    now: number,
  ): PendingCorporateEvent[] {
    const base = {
      holdingIsin: holding.scripCode?.isin,
      vendorId: etmId,
      source: 'et' as const,
      firstSeenAt: now,
    };
    const candidates: PendingCorporateEvent[] = [];

    for (const row of actions.dividend.filter((r) => r.companyId === etmId)) {
      const exDate = etDateToIso(row.xdDateLong, row.xdDateStr);
      if (!exDate) continue;
      const eligibleQuantity = this.eligibleAt(holding, exDate, true);
      if (eligibleQuantity <= 0) continue;
      const candidate: PendingCorporateEvent = {
        ...base,
        key: buildCorporateEventKey('dividend', exDate, row.value),
        section: 'dividend',
        announceDate: etDateToIso(
          row.announcementDateLong,
          row.announcementDateStr,
        ),
        exDate,
        dividendPerShare: row.value,
        dividendType: row.dividendType,
        eligibleQuantity,
        status: 'pending',
      };
      candidate.status = this.statusFor(candidate);
      candidates.push(candidate);
    }

    for (const row of actions.bonus.filter((r) => r.companyId === etmId)) {
      candidates.push(
        ...this.buildRatioCandidate(holding, base, 'bonus', row, now),
      );
    }

    for (const row of actions.split.filter((r) => r.companyId === etmId)) {
      const exDate = etDateToIso(row.xsDateLong, row.xsDateStr);
      const recordDate = etDateToIso(row.recordDateLong, row.recordDateStr);
      const eligibleQuantity = this.eligibleAt(holding, recordDate ?? exDate);
      if (!exDate || eligibleQuantity <= 0) continue;
      const factor = row.oldFaceValue / row.newFaceValue;
      const candidate: PendingCorporateEvent = {
        ...base,
        key: buildCorporateEventKey('split', exDate, factor),
        section: 'split',
        announceDate: etDateToIso(
          row.dateOfAnnouncementLong,
          row.dateOfAnnouncementStr,
        ),
        exDate,
        recordDate,
        oldFaceValue: row.oldFaceValue,
        newFaceValue: row.newFaceValue,
        eligibleQuantity,
        status: 'pending',
      };
      candidate.status = this.statusFor(candidate);
      candidates.push(candidate);
    }

    for (const row of actions.rights.filter((r) => r.companyId === etmId)) {
      candidates.push(
        ...this.buildRatioCandidate(holding, base, 'rights', row, now),
      );
    }

    return candidates;
  }

  private buildRatioCandidate(
    holding: Holding,
    base: Partial<PendingCorporateEvent>,
    section: 'bonus' | 'rights',
    row: EtBonusRow | EtRightsRow,
    now: number,
  ): PendingCorporateEvent[] {
    const isBonus = section === 'bonus';
    const exDate = isBonus
      ? etDateToIso(
          (row as EtBonusRow).xbDateLong,
          (row as EtBonusRow).xbDateStr,
        )
      : etDateToIso(
          (row as EtRightsRow).xrDateLong,
          (row as EtRightsRow).xrDateStr,
        );
    const recordDate = etDateToIso(
      (row as EtBonusRow).recordDateLong,
      (row as EtBonusRow).recordDateStr,
    );
    const eligibleQuantity = this.eligibleAt(holding, recordDate ?? exDate);

    if (!exDate || eligibleQuantity <= 0) return [];

    const ratioExisting = row.ratioExisting;
    const ratioOffered = isBonus
      ? (row as EtBonusRow).ratioOfferred
      : (row as EtRightsRow).ratioOffering;
    const rightsRow = !isBonus ? (row as EtRightsRow) : undefined;

    const candidate: PendingCorporateEvent = {
      ...(base as PendingCorporateEvent),
      key: buildCorporateEventKey(
        section,
        exDate,
        `${ratioOffered}:${ratioExisting}`,
      ),
      section,
      announceDate: etDateToIso(
        row.dateOfAnnouncementLong,
        row.dateOfAnnouncementStr,
      ),
      exDate,
      recordDate,
      ratioExisting,
      ratioOffered,
      eligibleQuantity,
      status: 'pending',
      firstSeenAt: now,
      ...(rightsRow
        ? {
            faceValueOffered: rightsRow.faceValueOfferedInstrument,
            rightsPremium: rightsRow.rightsPremium,
          }
        : {}),
    };
    candidate.status = this.statusFor(candidate);

    return [candidate];
  }
}
// Re-exported for callers that only need the status type.
export type { PendingEventStatus };
