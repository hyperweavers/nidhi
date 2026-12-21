import { Injectable } from '@angular/core';
import { liveQuery } from 'dexie';
import {
  exportDB,
  importInto,
  ExportProgress as Progress,
} from 'dexie-export-import';
import { from, Observable } from 'rxjs';
import { v4 as uuid } from 'uuid';

import { db } from '../../db/app.db';
import {
  PendingCorporateEvent,
  PendingEventStatus,
} from '../../models/corporate-action';
import { Holding, Transaction } from '../../models/portfolio';
import { Stock } from '../../models/stock';

@Injectable({
  providedIn: 'root',
})
export class StorageService {
  public stocks$: Observable<Holding[]>;

  constructor() {
    this.stocks$ = from(liveQuery<Holding[]>(() => db.stocks.toArray()));
  }

  public async addOrUpdate(
    holding: Stock | Holding,
    transaction: Transaction,
  ): Promise<void> {
    const stock = await db.stocks.get({
      'scripCode.isin': holding.scripCode.isin,
    });

    if (stock?.id) {
      await db.stocks.update(stock.id, {
        transactions: [...(stock.transactions ?? []), transaction],
        ...(stock.details?.sector?.name ||
        stock.details?.industry?.name ||
        stock.details?.marketCapType
          ? {}
          : { details: holding.details }),
      });
    } else {
      holding = {
        ...holding,
        id: uuid(),
        transactions: [transaction],
      };
      await db.stocks.add(holding, holding.id);
    }
  }

  public async delete(id: string): Promise<void> {
    await db.stocks.delete(id);
  }

  public async updateTransaction(
    holdingId: string,
    transactionId: string,
    updates: Partial<Transaction>,
  ): Promise<void> {
    const stock = await db.stocks.get(holdingId);

    if (stock) {
      await db.stocks.update(holdingId, {
        transactions: stock.transactions.map((t) =>
          t.id === transactionId ? { ...t, ...updates } : t,
        ),
      });
    }
  }

  public async deleteTransaction(
    holdingId: string,
    transactionId: string,
  ): Promise<void> {
    const stock = await db.stocks.get(holdingId);

    if (stock) {
      const transactions = stock.transactions.filter(
        (t) => t.id !== transactionId,
      );

      if (transactions.length === 0) {
        await db.stocks.delete(holdingId);
      } else {
        await db.stocks.update(holdingId, { transactions });
      }
    }
  }

  public async setPendingCorporateEvents(
    holdingId: string,
    events: PendingCorporateEvent[],
    syncAt?: number,
  ): Promise<void> {
    const stock = await db.stocks.get(holdingId);

    if (stock) {
      await db.stocks.update(holdingId, {
        pendingCorporateEvents: events,
        ...(syncAt ? { lastCorporateSyncAt: syncAt } : {}),
      });
    }
  }

  public async updatePendingEventStatus(
    holdingId: string,
    eventKey: string,
    status: PendingEventStatus,
    appliedTransactionId?: string,
  ): Promise<void> {
    const stock = await db.stocks.get(holdingId);

    if (stock) {
      await db.stocks.update(holdingId, {
        pendingCorporateEvents: (stock.pendingCorporateEvents ?? []).map(
          (event) =>
            event.key === eventKey
              ? {
                  ...event,
                  status,
                  ...(appliedTransactionId ? { appliedTransactionId } : {}),
                }
              : event,
        ),
      });
    }
  }

  /** Append the applied transaction and mark its suggestion applied atomically. */
  public async applyPendingCorporateEvent(
    holdingId: string,
    eventKey: string,
    transaction: Transaction,
  ): Promise<void> {
    const stock = await db.stocks.get(holdingId);

    if (stock) {
      await db.stocks.update(holdingId, {
        transactions: [...(stock.transactions ?? []), transaction],
        pendingCorporateEvents: (stock.pendingCorporateEvents ?? []).map(
          (event) =>
            event.key === eventKey
              ? {
                  ...event,
                  status: 'applied' as PendingEventStatus,
                  appliedTransactionId: transaction.id,
                }
              : event,
        ),
      });
    }
  }

  public async importDb(
    blob: Blob,
    progressCallback: (progress: Progress) => boolean,
  ): Promise<void> {
    await db.delete();

    await db.open();

    await importInto(db, blob, {
      progressCallback,
    });
  }

  public async exportDb(
    progressCallback: (progress: Progress) => boolean,
  ): Promise<Blob> {
    return await exportDB(db, {
      progressCallback,
    });
  }

  public async deleteDb(): Promise<void> {
    await db.delete();

    await db.open();
  }
}
