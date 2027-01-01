import { db } from '../../db/app.db';
import { StockCodesBackfillService } from './stock-codes-backfill.service';

jest.mock('../../db/app.db', () => ({
  db: {
    stocks: {
      toArray: jest.fn(),
      bulkPut: jest.fn(),
    },
  },
}));

const stocksMock = db.stocks as unknown as {
  toArray: jest.Mock;
  bulkPut: jest.Mock;
};

describe('StockCodesBackfillService', () => {
  let service: StockCodesBackfillService;
  let originalFetch: typeof global.fetch;

  beforeAll(() => {
    service = new StockCodesBackfillService();
    originalFetch = global.fetch;
  });

  beforeEach(() => {
    stocksMock.toArray.mockReset();
    stocksMock.bulkPut.mockReset();
    global.fetch = jest.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('should resolve when there are no stocks', async () => {
    stocksMock.toArray.mockResolvedValue([]);
    await expect(service.backfillMissingCodes()).resolves.toBeUndefined();
    expect(stocksMock.bulkPut).not.toHaveBeenCalled();
  });

  it('should update stocks with nseScripCode ending in EQ', async () => {
    stocksMock.toArray.mockResolvedValue([
      { id: '1', scripCode: {}, vendorCode: { etm: { primary: 'ABC' } } },
    ]);

    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            nseScripCode: 'RELIANCEEQ',
            bseScripCode: '500325',
            isinCode: 'INE002A01018',
            companyId: '1001',
            nse: { symbol: 'RELIANCE' },
            bse: { symbol: 'RELIANCE-BSE' },
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            result: [{ id: '2001', isinid: 'INE002A01018' }],
          }),
      });

    await service.backfillMissingCodes();

    expect(stocksMock.bulkPut).toHaveBeenCalled();
    const s = stocksMock.bulkPut.mock.calls[0][0][0];
    expect(s.scripCode.isin).toBe('INE002A01018');
    expect(s.scripCode.nse).toBe('RELIANCE');
    expect(s.scripCode.bse).toBe('500325');
  });

  it('should handle nseScripCode without EQ suffix', async () => {
    stocksMock.toArray.mockResolvedValue([
      { id: '1', scripCode: {}, vendorCode: { etm: { primary: 'ABC' } } },
    ]);

    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            nseScripCode: 'TCS',
            bseScripCode: '500570',
            isinCode: 'INE467A01021',
            companyId: '2002',
            bse: { symbol: 'TCS-BSE' },
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ result: [] }),
      });

    await service.backfillMissingCodes();

    expect(stocksMock.bulkPut).toHaveBeenCalled();
    const s = stocksMock.bulkPut.mock.calls[0][0][0];
    expect(s.scripCode.nse).toBe('TCS');
    expect(s.scripCode.bse).toBe('500570');
    expect(s.vendorCode.etm.chart).toBe('TCS-BSE');
  });

  it('should handle empty nseScripCode falling back to bseScripCode', async () => {
    stocksMock.toArray.mockResolvedValue([
      { id: '1', scripCode: {}, vendorCode: { etm: { primary: 'ABC' } } },
    ]);

    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            nseScripCode: '',
            bseScripCode: '500570',
            isinCode: 'INE467A01021',
            companyId: '2002',
          }),
      })
      .mockResolvedValueOnce({ ok: false });

    await service.backfillMissingCodes();

    expect(stocksMock.bulkPut).toHaveBeenCalled();
    const s = stocksMock.bulkPut.mock.calls[0][0][0];
    expect(s.scripCode.isin).toBe('INE467A01021');
    expect(s.scripCode.nse).toBe('');
    expect(s.scripCode.bse).toBe('500570');
  });

  it('should handle null nseScripCode and null bseScripCode', async () => {
    stocksMock.toArray.mockResolvedValue([
      { id: '1', scripCode: {}, vendorCode: { etm: { primary: 'ABC' } } },
    ]);

    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            nseScripCode: null,
            bseScripCode: null,
            isinCode: 'INE002A01018',
            companyId: '1001',
          }),
      })
      .mockResolvedValueOnce({ ok: false });

    await service.backfillMissingCodes();

    expect(stocksMock.bulkPut).toHaveBeenCalled();
    const s = stocksMock.bulkPut.mock.calls[0][0][0];
    expect(s.scripCode.isin).toBe('INE002A01018');
  });

  it('should handle secondary fetch with matching result by nse id', async () => {
    stocksMock.toArray.mockResolvedValue([
      { id: '1', scripCode: {}, vendorCode: { etm: { primary: 'ABC' } } },
    ]);

    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            nseScripCode: 'HDFCBANK',
            bseScripCode: '500180',
            isinCode: 'INE040A01034',
            companyId: '3003',
            nse: { symbol: 'HDFCBANK' },
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            result: [{ id: '3003mc', bseid: '500180' }],
          }),
      });

    await service.backfillMissingCodes();

    expect(stocksMock.bulkPut).toHaveBeenCalled();
    const s = stocksMock.bulkPut.mock.calls[0][0][0];
    expect(s.vendorCode.mc.primary).toBe('3003mc');
  });

  it('should handle secondary fetch with matching result by nseid', async () => {
    stocksMock.toArray.mockResolvedValue([
      { id: '1', scripCode: {}, vendorCode: { etm: { primary: 'ABC' } } },
    ]);

    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            nseScripCode: 'INFY',
            bseScripCode: '500075',
            isinCode: 'INE009A01021',
            companyId: '4004',
            nse: { symbol: 'INFY' },
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            result: [
              { id: 'mc-diff', isinid: 'DIFFERENT_ISIN' },
              { id: 'mc-match', nseid: 'INFY' },
            ],
          }),
      });

    await service.backfillMissingCodes();

    expect(stocksMock.bulkPut).toHaveBeenCalled();
    const s = stocksMock.bulkPut.mock.calls[0][0][0];
    expect(s.vendorCode.mc.primary).toBe('mc-match');
  });

  it('should handle secondary fetch with empty result', async () => {
    stocksMock.toArray.mockResolvedValue([
      { id: '1', scripCode: {}, vendorCode: { etm: { primary: 'ABC' } } },
    ]);

    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            nseScripCode: 'INFY',
            isinCode: 'INE009A01021',
            companyId: '4004',
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ result: [] }),
      });

    await service.backfillMissingCodes();

    expect(stocksMock.bulkPut).toHaveBeenCalled();
    const s = stocksMock.bulkPut.mock.calls[0][0][0];
    expect(s.vendorCode.mc.primary).toBe('');
  });

  it('should handle stock with all data missing', async () => {
    stocksMock.toArray.mockResolvedValue([
      {
        id: '1',
        scripCode: undefined,
        vendorCode: { etm: { primary: 'XYZ' } },
      },
    ]);

    (global.fetch as jest.Mock).mockRejectedValue(new Error('network error'));

    await service.backfillMissingCodes();

    expect(stocksMock.bulkPut).toHaveBeenCalled();
    const s = stocksMock.bulkPut.mock.calls[0][0][0];
    expect(s.scripCode).toBeUndefined();
  });

  it('should not call bulkPut when all stocks already have ISIN', async () => {
    stocksMock.toArray.mockResolvedValue([
      {
        id: '1',
        scripCode: { isin: 'INE002A01018' },
        vendorCode: { etm: { primary: 'ABC' } },
      },
    ]);
    await service.backfillMissingCodes();
    expect(stocksMock.bulkPut).not.toHaveBeenCalled();
  });

  it('should handle fetch failure gracefully', async () => {
    stocksMock.toArray.mockResolvedValue([
      { id: '1', scripCode: {}, vendorCode: { etm: { primary: 'ABC' } } },
    ]);
    (global.fetch as jest.Mock).mockRejectedValue(new Error('network error'));
    await service.backfillMissingCodes();
    expect(stocksMock.bulkPut).toHaveBeenCalled();
  });

  it('should handle non-ok response from primary fetch', async () => {
    stocksMock.toArray.mockResolvedValue([
      { id: '1', scripCode: {}, vendorCode: { etm: { primary: 'ABC' } } },
    ]);
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: false });
    await service.backfillMissingCodes();
    expect(stocksMock.bulkPut).toHaveBeenCalled();
  });

  it('should default isin to empty string when isinCode is null', async () => {
    stocksMock.toArray.mockResolvedValue([
      { id: '1', scripCode: {}, vendorCode: { etm: { primary: 'ABC' } } },
    ]);

    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            nseScripCode: 'SOMESTOCK',
            bseScripCode: '999999',
            isinCode: null,
            companyId: '5005',
            nse: { symbol: 'SOMESTOCK' },
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ result: [] }),
      });

    await service.backfillMissingCodes();

    expect(stocksMock.bulkPut).toHaveBeenCalled();
    const s = stocksMock.bulkPut.mock.calls[0][0][0];
    expect(s.scripCode.isin).toBe('');
    expect(s.scripCode.nse).toBe('SOMESTOCK');
    expect(s.scripCode.bse).toBe('999999');
  });

  it('should default isin to empty string when isinCode is empty', async () => {
    stocksMock.toArray.mockResolvedValue([
      { id: '1', scripCode: {}, vendorCode: { etm: { primary: 'ABC' } } },
    ]);

    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            nseScripCode: 'ANOTHER',
            bseScripCode: '111111',
            isinCode: '',
            companyId: '6006',
            nse: { symbol: 'ANOTHER' },
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ result: [] }),
      });

    await service.backfillMissingCodes();

    expect(stocksMock.bulkPut).toHaveBeenCalled();
    const s = stocksMock.bulkPut.mock.calls[0][0][0];
    expect(s.scripCode.isin).toBe('');
  });
});
