import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import { db } from '../../db/app.db';
import { PendingCorporateEvent } from '../../models/corporate-action';
import { TransactionType } from '../../models/portfolio';
import { Stock } from '../../models/stock';
import { StorageService } from './storage.service';

jest.mock('../../db/app.db', () => ({
  db: {
    stocks: {
      get: jest.fn(),
      update: jest.fn(),
      add: jest.fn(),
      delete: jest.fn(),
      toArray: jest.fn().mockResolvedValue([]),
    },
    delete: jest.fn(),
    open: jest.fn(),
  },
}));

jest.mock('dexie-export-import', () => ({
  importInto: jest.fn().mockResolvedValue(undefined),
  exportDB: jest.fn().mockResolvedValue(new Blob(['test'])),
}));

jest.mock('uuid', () => ({ v4: jest.fn().mockReturnValue('new-uuid') }));

jest.mock('dexie', () => {
  const { Observable } = jest.requireActual('rxjs');
  return {
    liveQuery: jest.fn().mockImplementation((fn) => {
      return new Observable((subscriber) => {
        Promise.resolve(fn()).then(
          (val) => {
            subscriber.next(val);
            subscriber.complete();
          },
          (err) => subscriber.error(err),
        );
      });
    }),
    Observable,
  };
});

describe('StorageService', () => {
  let service: StorageService;

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [StorageService],
    });
    service = TestBed.inject(StorageService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('stocks$ should emit initial empty array from liveQuery', async () => {
    const stocks = await firstValueFrom(service.stocks$);
    expect(stocks).toEqual([]);
    expect(db.stocks.toArray).toHaveBeenCalled();
  });

  describe('addOrUpdate', () => {
    const transaction = {
      id: 'new-tx',
      type: TransactionType.BUY,
      date: 2000,
      quantity: 5,
      price: 200,
    };

    const holding: Stock = {
      name: 'Test Stock',
      scripCode: { isin: 'TESTISIN001' },
      vendorCode: { etm: { primary: 'test', chart: '' }, mc: { primary: '' } },
      details: {
        sector: { id: '2', name: 'Technology' },
        industry: { id: 'ind-2', name: 'Software' },
        marketCapType: 'Large Cap',
      },
    };

    const existingTx = {
      id: 'tx1',
      type: TransactionType.BUY,
      date: 1000,
      quantity: 10,
      price: 100,
    };

    const existingHolding = {
      id: 'existing-id',
      name: 'Test Stock',
      scripCode: { isin: 'TESTISIN001' },
      vendorCode: { etm: { primary: 'test', chart: '' }, mc: { primary: '' } },
      transactions: [existingTx],
      details: {
        sector: { id: '2', name: 'Technology' },
        industry: { id: 'ind-2', name: 'Software' },
        marketCapType: 'Large Cap',
      },
    };

    it('should update existing stock with merged transactions and conditional details', async () => {
      (db.stocks.get as jest.Mock).mockResolvedValue(existingHolding);

      await service.addOrUpdate(holding, transaction);

      expect(db.stocks.get).toHaveBeenCalledWith({
        'scripCode.isin': 'TESTISIN001',
      });
      expect(db.stocks.update).toHaveBeenCalledWith('existing-id', {
        transactions: [...existingHolding.transactions, transaction],
      });
      expect(db.stocks.add).not.toHaveBeenCalled();
    });

    it('should add new stock with generated uuid and transaction when no existing stock found', async () => {
      (db.stocks.get as jest.Mock).mockResolvedValue(undefined);

      await service.addOrUpdate(holding, transaction);

      expect(db.stocks.add).toHaveBeenCalledWith(
        { ...holding, id: 'new-uuid', transactions: [transaction] },
        'new-uuid',
      );
      expect(db.stocks.update).not.toHaveBeenCalled();
    });

    it('should treat missing transactions on existing stock as empty list', async () => {
      (db.stocks.get as jest.Mock).mockResolvedValue({
        ...existingHolding,
        transactions: undefined,
      });

      await service.addOrUpdate(holding, transaction);

      expect(db.stocks.update).toHaveBeenCalledWith('existing-id', {
        transactions: [transaction],
      });
    });

    it('should NOT include details when existing stock already has sector', async () => {
      const existingWithSector = {
        ...existingHolding,
      };
      (db.stocks.get as jest.Mock).mockResolvedValue(existingWithSector);

      await service.addOrUpdate(holding, transaction);

      expect(db.stocks.update).toHaveBeenCalledWith(
        'existing-id',
        expect.not.objectContaining({ details: expect.anything() }),
      );
    });

    it('should include details when existing stock lacks sector', async () => {
      const existingNoSector = { ...existingHolding, details: undefined };
      (db.stocks.get as jest.Mock).mockResolvedValue(existingNoSector);

      await service.addOrUpdate(holding, transaction);

      expect(db.stocks.update).toHaveBeenCalledWith(
        'existing-id',
        expect.objectContaining({ details: holding.details }),
      );
    });

    it('should NOT include details when existing stock has industry but no sector', async () => {
      const existingIndustryOnly = {
        ...existingHolding,
        details: {
          sector: { id: '2', name: '' },
          industry: { id: 'ind-2', name: 'Software' },
          marketCapType: 'Large Cap',
        },
      };
      (db.stocks.get as jest.Mock).mockResolvedValue(existingIndustryOnly);

      await service.addOrUpdate(holding, transaction);

      expect(db.stocks.update).toHaveBeenCalledWith(
        'existing-id',
        expect.not.objectContaining({ details: expect.anything() }),
      );
    });

    it('should NOT include details when existing stock has marketCapType but no sector or industry', async () => {
      const existingMarketCapOnly = {
        ...existingHolding,
        details: {
          sector: { id: '2', name: '' },
          industry: { id: 'ind-2', name: '' },
          marketCapType: 'Large Cap',
        },
      };
      (db.stocks.get as jest.Mock).mockResolvedValue(existingMarketCapOnly);

      await service.addOrUpdate(holding, transaction);

      expect(db.stocks.update).toHaveBeenCalledWith(
        'existing-id',
        expect.not.objectContaining({ details: expect.anything() }),
      );
    });
  });

  describe('updateTransaction', () => {
    const existingTx = {
      id: 'tx1',
      type: TransactionType.BUY,
      date: 1000,
      quantity: 10,
      price: 100,
    };
    const existingHolding = {
      id: 'holding-id',
      name: 'Test',
      scripCode: { isin: 'TESTISIN001' },
      vendorCode: { etm: { primary: 'test', chart: '' }, mc: { primary: '' } },
      transactions: [existingTx],
    };

    it('should update the transaction when stock exists', async () => {
      (db.stocks.get as jest.Mock).mockResolvedValue(existingHolding);

      await service.updateTransaction('holding-id', 'tx1', { price: 150 });

      expect(db.stocks.get).toHaveBeenCalledWith('holding-id');
      expect(db.stocks.update).toHaveBeenCalledWith('holding-id', {
        transactions: [{ ...existingTx, price: 150 }],
      });
    });

    it('should do nothing when stock does not exist', async () => {
      (db.stocks.get as jest.Mock).mockResolvedValue(undefined);

      await service.updateTransaction('unknown-id', 'tx1', { price: 150 });

      expect(db.stocks.update).not.toHaveBeenCalled();
    });

    it('should keep non-matching transactions unchanged when updating one', async () => {
      const tx2 = {
        id: 'tx2',
        type: TransactionType.BUY,
        date: 2000,
        quantity: 5,
        price: 200,
      };
      const holdingWithMultiple = {
        ...existingHolding,
        transactions: [existingTx, tx2],
      };
      (db.stocks.get as jest.Mock).mockResolvedValue(holdingWithMultiple);

      await service.updateTransaction('holding-id', 'tx1', { price: 150 });

      expect(db.stocks.update).toHaveBeenCalledWith('holding-id', {
        transactions: [{ ...existingTx, price: 150 }, tx2],
      });
    });
  });

  describe('deleteTransaction', () => {
    const tx1 = {
      id: 'tx1',
      type: TransactionType.BUY,
      date: 1000,
      quantity: 10,
      price: 100,
    };
    const tx2 = {
      id: 'tx2',
      type: TransactionType.BUY,
      date: 2000,
      quantity: 5,
      price: 200,
    };

    it('should update stock when remaining transactions exist', async () => {
      const holding = {
        id: 'holding-id',
        name: 'Test',
        scripCode: { isin: 'TESTISIN001' },
        vendorCode: {
          etm: { primary: 'test', chart: '' },
          mc: { primary: '' },
        },
        transactions: [tx1, tx2],
      };
      (db.stocks.get as jest.Mock).mockResolvedValue(holding);

      await service.deleteTransaction('holding-id', 'tx1');

      expect(db.stocks.get).toHaveBeenCalledWith('holding-id');
      expect(db.stocks.update).toHaveBeenCalledWith('holding-id', {
        transactions: [tx2],
      });
      expect(db.stocks.delete).not.toHaveBeenCalled();
    });

    it('should delete stock when no transactions remain', async () => {
      const holding = {
        id: 'holding-id',
        name: 'Test',
        scripCode: { isin: 'TESTISIN001' },
        vendorCode: {
          etm: { primary: 'test', chart: '' },
          mc: { primary: '' },
        },
        transactions: [tx1],
      };
      (db.stocks.get as jest.Mock).mockResolvedValue(holding);

      await service.deleteTransaction('holding-id', 'tx1');

      expect(db.stocks.get).toHaveBeenCalledWith('holding-id');
      expect(db.stocks.delete).toHaveBeenCalledWith('holding-id');
      expect(db.stocks.update).not.toHaveBeenCalled();
    });

    it('should do nothing when stock does not exist', async () => {
      (db.stocks.get as jest.Mock).mockResolvedValue(undefined);

      await service.deleteTransaction('unknown-id', 'tx1');

      expect(db.stocks.delete).not.toHaveBeenCalled();
      expect(db.stocks.update).not.toHaveBeenCalled();
    });
  });

  describe('delete', () => {
    it('should call db.stocks.delete with the given id', async () => {
      await service.delete('stock-id');
      expect(db.stocks.delete).toHaveBeenCalledWith('stock-id');
    });
  });

  describe('importDb', () => {
    it('should delete db, open db, and import blob with progress callback', async () => {
      const blob = new Blob(['data']);
      const progressCallback = jest.fn();

      await service.importDb(blob, progressCallback);

      expect(db.delete).toHaveBeenCalled();
      expect(db.open).toHaveBeenCalled();
      const { importInto } = await import('dexie-export-import');
      expect(importInto).toHaveBeenCalledWith(db, blob, {
        progressCallback,
      });
    });
  });

  describe('exportDb', () => {
    it('should call exportDB with progress callback and return the blob', async () => {
      const progressCallback = jest.fn();

      const result = await service.exportDb(progressCallback);

      const { exportDB } = await import('dexie-export-import');
      expect(exportDB).toHaveBeenCalledWith(db, { progressCallback });
      expect(result).toBeInstanceOf(Blob);
    });
  });

  describe('deleteDb', () => {
    it('should call db.delete() then db.open()', async () => {
      await service.deleteDb();

      expect(db.delete).toHaveBeenCalled();
      expect(db.open).toHaveBeenCalled();
    });
  });
  describe('pending corporate events', () => {
    const pending: PendingCorporateEvent[] = [
      {
        key: 'dividend:2026-11-12:19',
        source: 'et',
        section: 'dividend',
        exDate: '2026-11-12',
        dividendPerShare: 19,
        status: 'pending',
        firstSeenAt: 1,
      },
    ];

    it('setPendingCorporateEvents updates events and sync time', async () => {
      (db.stocks.get as jest.Mock).mockResolvedValue({ id: 'h1' });
      (db.stocks.update as jest.Mock).mockResolvedValue(1);
      await service.setPendingCorporateEvents('h1', pending, 12345);
      expect(db.stocks.update).toHaveBeenCalledWith('h1', {
        pendingCorporateEvents: pending,
        lastCorporateSyncAt: 12345,
      });
    });

    it('setPendingCorporateEvents is a no-op for a missing holding', async () => {
      (db.stocks.get as jest.Mock).mockResolvedValue(undefined);
      await service.setPendingCorporateEvents('missing', pending);
      expect(db.stocks.update).not.toHaveBeenCalled();
    });

    it('updatePendingEventStatus maps only the matching event', async () => {
      (db.stocks.get as jest.Mock).mockResolvedValue({
        id: 'h1',
        pendingCorporateEvents: pending,
      });
      (db.stocks.update as jest.Mock).mockResolvedValue(1);
      await service.updatePendingEventStatus(
        'h1',
        'dividend:2026-11-12:19',
        'rejected',
      );
      expect(db.stocks.update).toHaveBeenCalledWith('h1', {
        pendingCorporateEvents: [{ ...pending[0], status: 'rejected' }],
      });
    });

    it('applyPendingCorporateEvent appends transaction and marks applied', async () => {
      (db.stocks.get as jest.Mock).mockResolvedValue({
        id: 'h1',
        transactions: [],
        pendingCorporateEvents: pending,
      });
      (db.stocks.update as jest.Mock).mockResolvedValue(1);
      const transaction = {
        id: 'tx9',
        type: TransactionType.DIVIDEND,
        date: 1000,
        quantity: 10,
        price: 19,
        amount: 190,
      };
      await service.applyPendingCorporateEvent(
        'h1',
        'dividend:2026-11-12:19',
        transaction,
      );
      expect(db.stocks.update).toHaveBeenCalledWith('h1', {
        transactions: [transaction],
        pendingCorporateEvents: [
          {
            ...pending[0],
            status: 'applied',
            appliedTransactionId: 'tx9',
          },
        ],
      });
    });

    it('applyPendingCorporateEvent is a no-op for a missing holding', async () => {
      (db.stocks.get as jest.Mock).mockResolvedValue(undefined);
      await service.applyPendingCorporateEvent('missing', 'k', {
        id: 'tx',
        type: TransactionType.BONUS,
        date: 1,
        quantity: 1,
        price: 0,
      });
      expect(db.stocks.update).not.toHaveBeenCalled();
    });
  });
});
