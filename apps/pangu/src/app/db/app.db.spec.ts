jest.mock('dexie', () => {
  const mockTable = {
    toArray: jest.fn(),
    bulkPut: jest.fn(),
  };
  class MockDexie {
    version = jest.fn().mockReturnThis();
    stores = jest.fn().mockReturnThis();
    stocks = mockTable;
  }
  return { __esModule: true, default: MockDexie, Table: class {} };
});

jest.mock('../services/core/stock-codes-backfill.service', () => ({
  StockCodesBackfillService: class {},
}));

jest.mock('flowbite');

describe('AppDB', () => {
  let db: { stocks: { toArray: jest.Mock; bulkPut: jest.Mock } };

  beforeAll(async () => {
    const mod = await import('./app.db');
    db = mod.db as never;
  });

  it('should create and export db instance', () => {
    expect(db).toBeDefined();
  });

  it('should apply every schema version from dexie.version.ts', () => {
    const mock = db as unknown as {
      version: jest.Mock;
      stores: jest.Mock;
    };
    expect(mock.version).toHaveBeenCalledTimes(5);
    expect(mock.version).toHaveBeenCalledWith(5);
    expect(mock.stores).toHaveBeenCalledWith(
      expect.objectContaining({
        stocks: '&id, &scripCode.isin',
        screeners: '&id, &name, isFavorite',
      }),
    );
  });

  it('should not register a ready hook (backfill lives in StockCodesBackfillService)', () => {
    expect((db as unknown as { on?: jest.Mock }).on).toBeUndefined();
  });
});
