import {
  provideHttpClient,
  withInterceptorsFromDi,
  withXhr,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { LOGGER } from '@nidhi/shared-logger';
import { BehaviorSubject, take } from 'rxjs';

import {
  SCREENER_QUOTES_ID,
  SCREENER_QUOTES_VIEW_ID,
} from '../../adapters/market.adapter';
import { Constants } from '../../constants';
import {
  mockCompanyDetails,
  mockHistory,
  mockIndexConstituents,
  mockIndexDetails,
  mockIndexQuotes,
  mockIntraDay,
  mockSearchResults,
  mockSearchSecondary,
  mockStockPeerChart,
} from '../../mocks/data';
import { ChartCategory, Period } from '../../models/chart';
import { Direction, ExchangeName, Status } from '../../models/market';
import { ColorScheme, RefreshInterval, Theme } from '../../models/settings';
import { MarketService } from './market.service';
import { SettingsService } from './settings.service';

const mockSettings = {
  theme: Theme.DARK,
  colorScheme: ColorScheme.DARK,
  refreshInterval: RefreshInterval.THIRTY_SECONDS,
};

const mockLogger = {
  captureException: jest.fn(),
  error: jest.fn(),
  warn: jest.fn(),
  info: jest.fn(),
  log: jest.fn(),
  debug: jest.fn(),
};

function createMockSettingsService() {
  const settingsSubject = new BehaviorSubject(mockSettings);
  return {
    settings$: settingsSubject.asObservable(),
    resize$: new BehaviorSubject(new Event('resize')).asObservable(),
    setTheme: jest.fn(),
    setRefreshInterval: jest.fn(),
  };
}

describe('MarketService', () => {
  let service: MarketService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr(), withInterceptorsFromDi()),
        provideHttpClientTesting(),
        { provide: LOGGER, useValue: mockLogger },
        { provide: SettingsService, useFactory: createMockSettingsService },
      ],
    });
    service = TestBed.inject(MarketService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('marketStatus$', () => {
    it('should emit market open status when vendor is live', fakeAsync(() => {
      let status: any;
      service.marketStatus$.pipe(take(1)).subscribe((s) => {
        status = s;
      });
      tick();
      const req = httpMock.expectOne(Constants.api.INDEX_BY_IDS);
      req.flush(mockIndexQuotes);
      tick();
      expect(status).toBeTruthy();
      expect(status.status).toBe(Status.OPEN);
      expect(status.lastUpdated).toBe(
        mockIndexQuotes.marketStatusDto.currentTime,
      );
    }));
  });

  describe('getStock', () => {
    it('should return full stock details from stock quote API', fakeAsync(() => {
      let result: any;
      service
        .getStock('comp-123')
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS).flush(mockIndexQuotes);
      tick();
      httpMock
        .expectOne(Constants.api.STOCK_QUOTE + 'comp-123')
        .flush(mockCompanyDetails);
      tick();
      expect(result).toBeTruthy();
      expect(result.name).toBe('Reliance Industries Ltd.');
      expect(result.details?.sector?.name).toBe('Oil & Gas');
      expect(result.details?.marketCapType).toBe('Large Cap');
    }));

    it('should return null without an HTTP call when code is empty', fakeAsync(() => {
      let result: any;
      service
        .getStock('')
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      tick();

      expect(result).toBeNull();
      expect(mockLogger.error).toHaveBeenCalledWith(
        'getStock called without a stock code!',
      );
      httpMock.expectNone(Constants.api.INDEX_BY_IDS);
    }));
  });

  describe('getStocks', () => {
    const makeScreenerRow = (
      assetId: string,
      fields: Record<string, string>,
      overrides: { assetName?: string; assetSymbol?: string } = {},
    ) => ({
      assetId,
      assetName: overrides.assetName ?? 'Reliance Industries Ltd.',
      assetSymbol: overrides.assetSymbol ?? 'RELIANCEEQ',
      assetExchangeId: '50',
      data: Object.entries(fields).map(([keyId, value]) => ({
        keyId,
        value,
        filterFormatValue: value,
      })),
    });

    it('should return empty array without an HTTP call when all codes are empty', fakeAsync(() => {
      let result: any;
      service
        .getStocks(['', ''])
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      tick();

      expect(result).toEqual([]);
      expect(mockLogger.error).toHaveBeenCalledWith(
        'getStocks called without any stock codes!',
      );
      httpMock.expectNone(Constants.api.SCREENER);
    }));

    it('should filter out empty codes before querying', fakeAsync(() => {
      let result: any;
      service
        .getStocks(['', 'comp-123'])
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS).flush(mockIndexQuotes);
      tick();
      const req = httpMock.expectOne(Constants.api.SCREENER);
      expect(req.request.body).toMatchObject({
        viewId: SCREENER_QUOTES_VIEW_ID,
        screenerId: SCREENER_QUOTES_ID,
        pageno: 1,
        pagesize: 1,
        queryCondition: 'Company ID In(comp-123)',
      });
      req.flush({
        totalRecords: 1,
        dataList: [
          makeScreenerRow('comp-123', {
            lastTradedPrice: '2,780.50',
            closePrice: '2,745.50',
            volume: '15,00,000',
          }),
        ],
      });
      tick();
      expect(result.length).toBe(1);
    }));
    it('should return mapped stocks for given codes', fakeAsync(() => {
      let result: any;
      service
        .getStocks(['comp-123', '12989'])
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS).flush(mockIndexQuotes);
      tick();
      const req = httpMock.expectOne(Constants.api.SCREENER);
      expect(req.request.body.pagesize).toBe(2);
      expect(req.request.body.queryCondition).toBe(
        'Company ID In(comp-123, 12989)',
      );
      req.flush({
        totalRecords: 2,
        dataList: [
          makeScreenerRow('comp-123', {
            lastTradedPrice: '2,780.50',
            closePrice: '2,745.50',
            volume: '15,00,000',
          }),
          makeScreenerRow(
            '12989',
            {
              lastTradedPrice: '545.50',
              closePrice: '544.25',
              volume: '47,079',
            },
            {
              assetName: 'JK Lakshmi Cement Ltd.',
              assetSymbol: 'JKLAKSHMIEQ',
            },
          ),
        ],
      });
      tick();
      expect(result.length).toBe(2);

      const reliance = result.find(
        (s: any) => s.vendorCode.etm.primary === 'comp-123',
      );
      expect(reliance.name).toBe('Reliance Industries Ltd.');
      expect(reliance.scripCode.nse).toBe('RELIANCE');
      expect(reliance.vendorCode.etm.chart).toBe('RELIANCEEQ');
      expect(reliance.quote.nse.price).toBe(2780.5);
      expect(reliance.quote.nse.close).toBe(2745.5);
      expect(reliance.quote.nse.change.value).toBeCloseTo(35);
      expect(reliance.quote.nse.change.percentage).toBeCloseTo(
        (35 / 2745.5) * 100,
      );
      expect(reliance.quote.nse.change.direction).toBe(Direction.UP);
      expect(reliance.quote.nse.volume).toBe(1500000);

      const jkLakshmi = result.find(
        (s: any) => s.vendorCode.etm.primary === '12989',
      );
      expect(jkLakshmi.scripCode.nse).toBe('JKLAKSHMI');
      expect(jkLakshmi.quote.nse.change.value).toBeCloseTo(1.25);
      expect(jkLakshmi.quote.nse.change.percentage).toBeCloseTo(
        (1.25 / 544.25) * 100,
      );
    }));

    it('should return empty array when screener returns no rows', fakeAsync(() => {
      let result: any;
      service
        .getStocks(['comp-123'])
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS).flush(mockIndexQuotes);
      tick();
      httpMock
        .expectOne(Constants.api.SCREENER)
        .flush({ totalRecords: 0, dataList: [] });
      tick();
      expect(result).toEqual([]);
    }));

    it('should return empty array when screener request errors', fakeAsync(() => {
      let result: any;
      service
        .getStocks(['comp-123'])
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS).flush(mockIndexQuotes);
      tick();
      httpMock
        .expectOne(Constants.api.SCREENER)
        .flush({}, { status: 503, statusText: 'Service Unavailable' });
      tick();
      expect(result).toEqual([]);
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('Failed to fetch stocks from screener API'),
      );
    }));

    it('should return only the rows returned when screener drops unknown codes', fakeAsync(() => {
      let result: any;
      service
        .getStocks(['16224', '999999999'])
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS).flush(mockIndexQuotes);
      tick();
      httpMock.expectOne(Constants.api.SCREENER).flush({
        totalRecords: 1,
        dataList: [
          makeScreenerRow(
            '16224',
            {
              lastTradedPrice: '415.00',
              closePrice: '405.05',
              volume: '20,13,766',
            },
            {
              assetName: 'Jubilant Foodworks Ltd.',
              assetSymbol: 'JUBLFOODEQ',
            },
          ),
        ],
      });
      tick();
      expect(result.length).toBe(1);
      expect(result[0].vendorCode.etm.primary).toBe('16224');
      expect(result[0].quote.nse.change.value).toBeCloseTo(9.95);
      expect(result[0].quote.nse.volume).toBe(2013766);
    }));

    it('should map stocks without closePrice with zero change', fakeAsync(() => {
      let result: any;
      service
        .getStocks(['comp-123'])
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS).flush(mockIndexQuotes);
      tick();
      httpMock.expectOne(Constants.api.SCREENER).flush({
        totalRecords: 1,
        dataList: [
          makeScreenerRow('comp-123', {
            lastTradedPrice: '2,780.50',
            volume: '15,00,000',
          }),
        ],
      });
      tick();
      expect(result.length).toBe(1);
      expect(result[0].quote.nse.price).toBe(2780.5);
      expect(result[0].quote.nse.close).toBeUndefined();
      expect(result[0].quote.nse.change.value).toBe(0);
      expect(result[0].quote.nse.change.percentage).toBe(0);
    }));
  });

  describe('getIndex', () => {
    it('should return index from index-byid API', fakeAsync(() => {
      let result: any;
      service
        .getIndex('2369', ExchangeName.NSE)
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS).flush(mockIndexQuotes);
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS + '?indexids=2369').flush({
        ...mockIndexQuotes,
        indicesList: mockIndexQuotes.indicesList.filter(
          (index) => index.indexId === '2369',
        ),
      });
      tick();
      expect(result).toBeTruthy();
      expect(result.name).toBe('Nifty 50');
      expect(result.quote.value).toBe(22000);
    }));

    it('should return full details with complete flag', fakeAsync(() => {
      let result: any;
      service
        .getIndex('2369', ExchangeName.NSE, true)
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS).flush(mockIndexQuotes);
      tick();
      httpMock
        .expectOne(Constants.api.INDEX_QUOTE + '2369')
        .flush(mockIndexDetails);
      tick();
      httpMock
        .expectOne((req) => req.url.includes('getIndexByIds'))
        .flush(mockIndexConstituents);
      tick();
      expect(result).toBeTruthy();
      expect(result.name).toBe('Nifty 50');
      expect(result.metrics?.pe).toBe(22);
    }));
  });

  describe('getMainIndices', () => {
    it('should return main indices (Nifty 50 + BSE Sensex)', fakeAsync(() => {
      let result: any;
      service
        .getMainIndices()
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS).flush(mockIndexQuotes);
      tick();
      const req = httpMock.expectOne((r) =>
        r.url.startsWith(Constants.api.INDEX_BY_IDS),
      );
      expect(
        new URL(req.request.urlWithParams).searchParams.get('indexids'),
      ).toBe('2369,2365');
      req.flush(mockIndexQuotes);
      tick();
      expect(result.length).toBe(2);
      expect(result.some((i: any) => i.name.includes('Nifty'))).toBe(true);
      expect(result.some((i: any) => i.name.includes('Sensex'))).toBe(true);
    }));
  });

  describe('getIndices', () => {
    it('should return mapped indices for given codes', fakeAsync(() => {
      let result: any;
      service
        .getIndices(['2369'])
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS).flush(mockIndexQuotes);
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS + '?indexids=2369').flush({
        ...mockIndexQuotes,
        indicesList: mockIndexQuotes.indicesList.filter(
          (index) => index.indexId === '2369',
        ),
      });
      tick();
      expect(result.length).toBe(1);
      expect(result[0].id).toBe('2369');
      expect(result[0].name).toBe('Nifty 50');
      expect(result[0].exchange).toBe(ExchangeName.NSE);
      expect(result[0].quote?.value).toBe(22000);
      expect(result[0].quote?.change.percentage).toBe(0.5);
      expect(result[0].quote?.change.value).toBe(100);
      expect(result[0].quote?.change.direction).toBe(Direction.UP);
      expect(result[0].quote?.advance).toEqual({ percentage: 70, value: 35 });
      expect(result[0].quote?.decline).toEqual({ percentage: 30, value: 15 });
      expect(result[0].quote?.fiftyTwoWeekHigh).toBe(23000);
      expect(result[0].quote?.fiftyTwoWeekLow).toBe(20000);
      expect(result[0].performance?.monthly.percentage).toBe(2.5);
      expect(result[0].performance?.yearly.one.value).toBe(600);
    }));

    it('should map BSE exchange from index-byid response', fakeAsync(() => {
      let result: any;
      service
        .getIndices(['2365'])
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS).flush(mockIndexQuotes);
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS + '?indexids=2365').flush({
        ...mockIndexQuotes,
        indicesList: mockIndexQuotes.indicesList.filter(
          (index) => index.indexId === '2365',
        ),
      });
      tick();
      expect(result.length).toBe(1);
      expect(result[0].exchange).toBe(ExchangeName.BSE);
      expect(result[0].name).toBe('BSE Sensex');
    }));

    it('should return empty array when index-byid returns no indices', fakeAsync(() => {
      let result: any;
      service
        .getIndices(['2369'])
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS).flush(mockIndexQuotes);
      tick();
      httpMock
        .expectOne(Constants.api.INDEX_BY_IDS + '?indexids=2369')
        .flush({ ...mockIndexQuotes, indicesList: [] });
      tick();
      expect(result).toEqual([]);
    }));

    it('should return empty array when index-byid request errors', fakeAsync(() => {
      let result: any;
      service
        .getIndices(['2369'])
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS).flush(mockIndexQuotes);
      tick();
      httpMock
        .expectOne(Constants.api.INDEX_BY_IDS + '?indexids=2369')
        .flush({}, { status: 503, statusText: 'Service Unavailable' });
      tick();
      expect(result).toEqual([]);
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('Failed to fetch indices'),
      );
    }));
  });

  describe('getHistoricalChart', () => {
    it('should return chart data for stock', fakeAsync(() => {
      let result: any;
      service
        .getHistoricalChart('comp-123', ChartCategory.STOCK)
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      httpMock
        .expectOne((req) => req.url.includes('history'))
        .flush(mockHistory);
      tick();
      expect(result.length).toBeGreaterThan(0);
    }));

    it('should return empty array when noData is true', fakeAsync(() => {
      let result: any;
      service
        .getHistoricalChart('comp-123', ChartCategory.STOCK)
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      httpMock
        .expectOne((req) => req.url.includes('history'))
        .flush({ ...mockHistory, noData: true, dates: [] });
      tick();
      expect(result).toEqual([]);
    }));

    it('should log error and return empty for empty symbol', () => {
      let result: any;
      service
        .getHistoricalChart('', ChartCategory.STOCK)
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      expect(result).toEqual([]);
      expect(mockLogger.error).toHaveBeenCalled();
    });

    it('should return chart data for index', fakeAsync(() => {
      let result: any;
      service
        .getHistoricalChart('2369', ChartCategory.INDEX)
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      httpMock
        .expectOne((req) => req.url.includes('history'))
        .flush(mockHistory);
      tick();
      expect(result.length).toBeGreaterThan(0);
      expect(result[0].lineColor).toBeDefined();
    }));

    it('should log error for unknown index symbol', () => {
      let result: any;
      service
        .getHistoricalChart('unknown-index', ChartCategory.INDEX)
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      expect(result).toEqual([]);
      expect(mockLogger.error).toHaveBeenCalled();
    });

    it('should handle single data point with no previous day close', fakeAsync(() => {
      let result: any;
      const singlePointHistory = {
        ...mockHistory,
        dates: ['2024-01-15'],
        o: [2760],
        c: [2780.5],
        h: [2800],
        l: [2750],
        v: [1500000],
      };
      service
        .getHistoricalChart('comp-123', ChartCategory.STOCK)
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      httpMock
        .expectOne((req) => req.url.includes('history'))
        .flush(singlePointHistory);
      tick();
      expect(result.length).toBe(1);
      expect(result[0].change).toBeUndefined();
    }));

    it('should keep the last close when the final date is duplicated', fakeAsync(() => {
      let result: any;
      service
        .getHistoricalChart('comp-123', ChartCategory.STOCK)
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      httpMock
        .expectOne((req) => req.url.includes('history'))
        .flush({
          ...mockHistory,
          dates: ['2024-01-11', '2024-01-12', '2024-01-12'],
          o: [100, 105, 115],
          c: [100, 110, 121],
          h: [112, 115, 125],
          l: [98, 108, 118],
          v: [1000, 1000, 0],
        });
      tick();

      expect(result.length).toBe(2);
      expect(result[1].value).toBe(121);
      expect(result[1].close).toBe(121);
      expect(result[1].change?.percentage).toBeCloseTo(21, 6);
    }));

    it('should set red line color for downward trend', fakeAsync(() => {
      let result: any;
      const downHistory = {
        ...mockHistory,
        dates: ['2024-01-15', '2024-01-14'],
        c: [120, 100],
        o: [125, 105],
        h: [130, 110],
        l: [115, 95],
        v: [1000, 1000],
      };
      service
        .getHistoricalChart('comp-123', ChartCategory.STOCK)
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      httpMock
        .expectOne((req) => req.url.includes('history'))
        .flush(downHistory);
      tick();
      expect(result[1].lineColor).toBe('#ef4444');
    }));
  });

  describe('getIntraDayChart', () => {
    it('should return intraday chart data', fakeAsync(() => {
      let result: any;
      service
        .getIntraDayChart('RELIANCE', ChartCategory.STOCK)
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS).flush(mockIndexQuotes);
      tick();
      httpMock
        .expectOne((req) => req.url.includes('intra'))
        .flush(mockIntraDay);
      tick();
      expect(result.length).toBeGreaterThan(0);
    }));

    it('should log error and return empty for empty symbol', () => {
      let result: any;
      service
        .getIntraDayChart('', ChartCategory.STOCK)
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      expect(result).toEqual([]);
      expect(mockLogger.error).toHaveBeenCalled();
    });

    it('should return empty array when intraday status is no_data', fakeAsync(() => {
      let result: any;
      service
        .getIntraDayChart('RELIANCE', ChartCategory.STOCK)
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS).flush(mockIndexQuotes);
      tick();
      httpMock
        .expectOne((req) => req.url.includes('intra'))
        .flush({ s: 'no_data', data: [] });
      tick();
      expect(result).toEqual([]);
    }));

    it('should handle intraday with null/undefined data', fakeAsync(() => {
      let result: any;
      service
        .getIntraDayChart('RELIANCE', ChartCategory.STOCK)
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS).flush(mockIndexQuotes);
      tick();
      httpMock.expectOne((req) => req.url.includes('intra')).flush({ s: 'ok' });
      tick();
      expect(result).toEqual([]);
    }));

    it('should return intraday data for index', fakeAsync(() => {
      let result: any;
      service
        .getIntraDayChart('2369', ChartCategory.INDEX)
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS).flush(mockIndexQuotes);
      tick();
      httpMock
        .expectOne((req) => req.url.includes('intra'))
        .flush(mockIntraDay);
      tick();
      expect(result.length).toBeGreaterThan(0);
    }));
  });

  describe('search', () => {
    it('should return results for valid query', fakeAsync(() => {
      let result: any;
      service
        .search('Reliance')
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      httpMock
        .expectOne(Constants.api.STOCK_SEARCH + 'Reliance')
        .flush(mockSearchResults);
      tick();
      expect(result.length).toBeGreaterThan(0);
      expect(result[0].name).toContain('Reliance');
    }));

    it('should return empty array for empty query', () => {
      let result: any;
      service
        .search('')
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      expect(result).toEqual([]);
    });
  });

  describe('searchSecondary', () => {
    it('should return secondary results', fakeAsync(() => {
      let result: any;
      service
        .searchSecondary('500325')
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      httpMock
        .expectOne(Constants.api.STOCK_SEARCH_SECONDARY + '500325')
        .flush(mockSearchSecondary);
      tick();
      expect(result.length).toBeGreaterThan(0);
      expect(result[0].scripCode.bse).toBe('500325');
    }));

    it('should return empty array for empty query', () => {
      let result: any;
      service
        .searchSecondary('')
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      expect(result).toEqual([]);
    });

    it('should return empty array when response has no result key', fakeAsync(() => {
      let result: any;
      service
        .searchSecondary('500325')
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      httpMock
        .expectOne(Constants.api.STOCK_SEARCH_SECONDARY + '500325')
        .flush({});
      tick();
      expect(result).toEqual([]);
    }));

    it('should handle bseid being "0" and set bse to undefined', fakeAsync(() => {
      let result: any;
      const mockWithZeroBse = {
        ...mockSearchSecondary,
        result: [
          {
            ...mockSearchSecondary.result[0],
            bseid: '0',
          },
        ],
      };
      service
        .searchSecondary('test')
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      httpMock
        .expectOne(Constants.api.STOCK_SEARCH_SECONDARY + 'test')
        .flush(mockWithZeroBse);
      tick();
      expect(result[0].scripCode.bse).toBeUndefined();
    }));

    it('should default to name when fullnm is missing', fakeAsync(() => {
      let result: any;
      const mockNoFullnm = {
        ...mockSearchSecondary,
        result: [
          {
            ...mockSearchSecondary.result[0],
            fullnm: '',
          },
        ],
      };
      service
        .searchSecondary('test')
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      httpMock
        .expectOne(Constants.api.STOCK_SEARCH_SECONDARY + 'test')
        .flush(mockNoFullnm);
      tick();
      expect(result[0].name).toBe('Reliance Industries Ltd.');
    }));
  });

  describe('getHistoricPeerChart', () => {
    it('should return peer chart data', fakeAsync(() => {
      let result: any;
      service
        .getHistoricPeerChart(['RELIANCE'], Period.ONE_MONTH)
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      httpMock
        .expectOne((req) => req.url.includes('peercharts'))
        .flush(mockStockPeerChart);
      tick();
      expect(result.length).toBeGreaterThan(0);
      expect(result[0].symbol).toBe('RELIANCE');
    }));

    it('should return empty array for unsupported ONE_DAY period', () => {
      let result: any;
      service
        .getHistoricPeerChart(['RELIANCE'], Period.ONE_DAY)
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      expect(result).toEqual([]);
      expect(mockLogger.error).toHaveBeenCalled();
    });

    it('should return empty array for empty symbols', () => {
      let result: any;
      service
        .getHistoricPeerChart([], Period.ONE_MONTH)
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      expect(result).toEqual([]);
      expect(mockLogger.error).toHaveBeenCalled();
    });

    it('should return empty array when results is null/undefined', fakeAsync(() => {
      let result: any;
      service
        .getHistoricPeerChart(['RELIANCE'], Period.ONE_MONTH)
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      httpMock
        .expectOne((req) => req.url.includes('peercharts'))
        .flush({ results: null });
      tick();
      expect(result).toEqual([]);
    }));

    it('should return empty array when results is empty', fakeAsync(() => {
      let result: any;
      service
        .getHistoricPeerChart(['RELIANCE'], Period.ONE_MONTH)
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      httpMock
        .expectOne((req) => req.url.includes('peercharts'))
        .flush({ results: [] });
      tick();
      expect(result).toEqual([]);
    }));

    it('should return empty array when period cannot be mapped to frequency', () => {
      let result: any;
      service
        .getHistoricPeerChart(['RELIANCE'], '2W' as Period)
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      expect(result).toEqual([]);
      expect(mockLogger.error).toHaveBeenCalledWith(
        'Unable to map period with frequency: 2W',
      );
    });
  });

  describe('getIntraDayPeerChart', () => {
    it('should return intraday peer chart data', fakeAsync(() => {
      let result: any;
      service
        .getIntraDayPeerChart(['RELIANCE'])
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      httpMock
        .expectOne((req) => req.url.includes('peercharts'))
        .flush(mockStockPeerChart);
      tick();
      expect(result.length).toBeGreaterThan(0);
    }));

    it('should return empty array for empty symbols', () => {
      let result: any;
      service
        .getIntraDayPeerChart([])
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      expect(result).toEqual([]);
      expect(mockLogger.error).toHaveBeenCalled();
    });

    it('should return empty array when results length is 0', fakeAsync(() => {
      let result: any;
      service
        .getIntraDayPeerChart(['RELIANCE'])
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      httpMock
        .expectOne((req) => req.url.includes('peercharts'))
        .flush({ results: [] });
      tick();
      expect(result).toEqual([]);
    }));
  });

  describe('getStock details mapping', () => {
    it('should handle nseScripCode without EQ suffix', fakeAsync(() => {
      let result: any;
      const detailsNoEq = {
        ...mockCompanyDetails,
        nseScripCode: 'RELIANCE',
      };
      service
        .getStock('comp-123')
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS).flush(mockIndexQuotes);
      tick();
      httpMock
        .expectOne(Constants.api.STOCK_QUOTE + 'comp-123')
        .flush(detailsNoEq);
      tick();
      expect(result.scripCode.nse).toBe('RELIANCE');
    }));

    it('should handle missing nseScripCode', fakeAsync(() => {
      let result: any;
      const detailsNoNseScrip = {
        ...mockCompanyDetails,
        nseScripCode: undefined,
        bseScripCode: '500325',
        nse: undefined,
        bse: {
          ...mockCompanyDetails.nse!,
          exchangeID: '47',
          symbol: 'RELIANCE',
        },
      };
      service
        .getStock('comp-123')
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS).flush(mockIndexQuotes);
      tick();
      httpMock
        .expectOne(Constants.api.STOCK_QUOTE + 'comp-123')
        .flush(detailsNoNseScrip);
      tick();
      expect(result).toBeTruthy();
      expect(result.scripCode.nse).toBeUndefined();
      expect(result.quote.nse).toBeUndefined();
      expect(result.quote.bse).toBeDefined();
    }));

    it('should handle missing both nse and bse data', fakeAsync(() => {
      let result: any;
      const detailsNoExchanges = {
        ...mockCompanyDetails,
        nse: undefined,
        bse: undefined,
      };
      service
        .getStock('comp-123')
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS).flush(mockIndexQuotes);
      tick();
      httpMock
        .expectOne(Constants.api.STOCK_QUOTE + 'comp-123')
        .flush(detailsNoExchanges);
      tick();
      expect(result).toBeTruthy();
      expect(result.quote.nse).toBeUndefined();
      expect(result.quote.bse).toBeUndefined();
      expect(result.performance.nse).toBeUndefined();
      expect(result.performance.bse).toBeUndefined();
    }));
  });

  describe('getIndex with complete flag (getIndexDetails)', () => {
    it('should handle empty constituents companies', fakeAsync(() => {
      let result: any;
      const emptyConstituents = {
        ...mockIndexConstituents,
        searchresult: [
          {
            ...mockIndexConstituents.searchresult[0],
            companies: [],
          },
        ],
      };
      service
        .getIndex('2369', ExchangeName.NSE, true)
        .pipe(take(1))
        .subscribe((s) => {
          result = s;
        });
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS).flush(mockIndexQuotes);
      tick();
      httpMock
        .expectOne(Constants.api.INDEX_QUOTE + '2369')
        .flush(mockIndexDetails);
      tick();
      httpMock
        .expectOne((req) => req.url.includes('getIndexByIds'))
        .flush(emptyConstituents);
      tick();
      expect(result).toBeTruthy();
      expect(result.constituents).toEqual([]);
    }));
  });

  describe('marketStatus$', () => {
    it('should emit closed status when vendor is not live', fakeAsync(() => {
      let status: any;
      service.marketStatus$.pipe(take(1)).subscribe((s) => {
        status = s;
      });
      tick();
      const req = httpMock.expectOne(Constants.api.INDEX_BY_IDS);
      req.flush({
        ...mockIndexQuotes,
        marketStatusDto: {
          ...mockIndexQuotes.marketStatusDto,
          currentMarketStatus: 'CLOSED',
        },
      });
      tick();
      expect(status.status).toBe(Status.CLOSED);
    }));

    it('should trigger market status refresh when refresh() is called', fakeAsync(() => {
      let callCount = 0;
      service.marketStatus$.subscribe(() => {
        callCount++;
      });
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS).flush(mockIndexQuotes);
      tick();
      const before = callCount;
      service.refresh();
      tick();
      httpMock.expectOne(Constants.api.INDEX_BY_IDS).flush(mockIndexQuotes);
      tick();
      expect(callCount).toBeGreaterThan(before);
    }));
  });

  describe('getIpoFinancials', () => {
    const flushFinancials = () => {
      const reqs = httpMock.match((req) =>
        req.url.includes('etservicestockapps'),
      );
      expect(reqs.length).toBe(4);
      reqs.forEach((req) => req.flush({}));
      return reqs;
    };

    it('should pass the type param for standalone', () => {
      service.getIpoFinancials('2231724', 'standalone').subscribe();
      const reqs = flushFinancials();
      for (const req of reqs) {
        expect(req.request.urlWithParams).toContain('type=standalone');
      }
    });

    it('should omit the type param for consolidated', () => {
      service.getIpoFinancials('2231724', 'consolidated').subscribe();
      const reqs = flushFinancials();
      for (const req of reqs) {
        expect(req.request.urlWithParams).not.toContain('type=');
      }
    });

    it('should omit the type param for falsy type', () => {
      service.getIpoFinancials('2231724', '' as unknown as string).subscribe();
      const reqs = flushFinancials();
      for (const req of reqs) {
        expect(req.request.urlWithParams).not.toContain('type=');
      }
    });
  });

  describe('IPO endpoints', () => {
    it('should fetch the IPO calendar for a key', () => {
      service.getIpoCalendar('SEP_2026').subscribe();
      const req = httpMock.expectOne(`${Constants.api.IPO_CALENDAR}SEP_2026`);
      expect(req.request.method).toBe('GET');
      req.flush({ calendarList: [] });
    });

    it('should fetch IPO details for a company', () => {
      service.getIpoDetails('2269154').subscribe();
      const req = httpMock.expectOne(`${Constants.api.IPO_DETAILS}2269154`);
      expect(req.request.method).toBe('GET');
      req.flush({ success: true });
    });

    it('should fetch IPO links for a company', () => {
      service.getIpoDetailsOnly('2269154').subscribe();
      const req = httpMock.expectOne(
        `${Constants.api.IPO_DETAILS_ONLY}2269154`,
      );
      expect(req.request.method).toBe('GET');
      req.flush({});
    });

    it('should fetch the listed IPO overview', () => {
      service.getIpoListedOverview().subscribe();
      const req = httpMock.expectOne(Constants.api.IPO_LISTED);
      expect(req.request.method).toBe('GET');
      req.flush({ results: [] });
    });

    it('should fetch an open IPO overview page', () => {
      service.getIpoOverviewOpen(2).subscribe();
      const req = httpMock.expectOne(
        `${Constants.api.IPO_OVERVIEW}?section=open&pageSize=5&pageNo=2`,
      );
      expect(req.request.method).toBe('GET');
      req.flush({});
    });

    it('should fetch the upcoming IPO overview', () => {
      service.getIpoOverviewUpcoming().subscribe();
      const req = httpMock.expectOne(
        `${Constants.api.IPO_OVERVIEW}?section=upcoming&pageSize=1000`,
      );
      expect(req.request.method).toBe('GET');
      req.flush({ upcomingIpoList: [] });
    });

    it('should fetch the listing-soon IPO overview', () => {
      service.getIpoOverviewListing().subscribe();
      const req = httpMock.expectOne(
        `${Constants.api.IPO_OVERVIEW}?section=listing&pageSize=1000`,
      );
      expect(req.request.method).toBe('GET');
      req.flush({ listingSoonIpoList: [] });
    });

    it('should fetch draft IPO issues with default pagination', () => {
      service.getIpoDraftIssues().subscribe();
      const req = httpMock.expectOne(
        `${Constants.api.IPO_DRAFT}?page=1&limit=${Constants.configs.defaults.IPO_DRAFT_PAGE_SIZE}`,
      );
      expect(req.request.method).toBe('GET');
      req.flush({ success: 1, data: [] });
    });

    it('should fetch a draft IPO issues page', () => {
      service.getIpoDraftIssues(2).subscribe();
      const req = httpMock.expectOne(
        `${Constants.api.IPO_DRAFT}?page=2&limit=20`,
      );
      expect(req.request.method).toBe('GET');
      req.flush({ success: 1, data: [] });
    });

    it('should fetch the IPO stock quote', () => {
      service.getIpoStockQuote('2269154').subscribe();
      const req = httpMock.expectOne(`${Constants.api.STOCK_QUOTE}2269154`);
      expect(req.request.method).toBe('GET');
      req.flush(null);
    });
  });

  describe('Screener endpoints', () => {
    it('should fetch the screener field mapping', () => {
      service.getScreenerFieldMapping().subscribe((res) => {
        expect(res.datainfo).toBeTruthy();
      });
      const req = httpMock.expectOne(Constants.api.SCREENER_FIELDS);
      expect(req.request.method).toBe('GET');
      req.flush({ datainfo: {} });
    });

    it('should post a screener preview with defaults', () => {
      service.getScreenerPreview('Market Cap > 100').subscribe((res) => {
        expect(res.totalRecords).toBe(1);
      });
      const req = httpMock.expectOne(Constants.api.SCREENER);
      expect(req.request.method).toBe('POST');
      expect(req.request.body.queryCondition).toBe('Market Cap > 100');
      expect(req.request.body.pagesize).toBe(20);
      expect(req.request.body.pageno).toBe(1);
      req.flush({ totalRecords: 1, dataList: [] });
    });

    it('should post a screener preview with custom pagination', () => {
      service.getScreenerPreview('q', 50, 3).subscribe();
      const req = httpMock.expectOne(Constants.api.SCREENER);
      expect(req.request.body.pagesize).toBe(50);
      expect(req.request.body.pageno).toBe(3);
      req.flush({ totalRecords: 0, dataList: [] });
    });
  });

  describe('getCorporateActions', () => {
    it('posts one batched request per event type and merges pages', () => {
      let result: unknown;
      service.getCorporateActions(['13616']).subscribe((res) => {
        result = res;
      });

      const emptyPage = {
        searchresult: [],
        pagesummary: {
          totalRecords: 0,
          totalpages: 0,
          pagesize: 500,
          pageno: 1,
        },
      };
      const dividendReq = httpMock.expectOne(
        (r) => r.url === Constants.api.CORPORATE_DIVIDEND,
      );
      expect(dividendReq.request.method).toBe('POST');
      expect(dividendReq.request.body).toMatchObject({
        filterValue: ['13616'],
        filterType: 'company',
        duration: 'default',
        pageNo: 1,
        pageSize: 500,
      });
      dividendReq.flush({
        searchresult: [{ companyId: '13616', value: 19 }],
        pagesummary: {
          totalRecords: 2,
          totalpages: 2,
          pagesize: 500,
          pageno: 1,
        },
      });

      const dividendPage2 = httpMock.expectOne(
        (r) => r.url === Constants.api.CORPORATE_DIVIDEND,
      );
      expect(dividendPage2.request.body.pageNo).toBe(2);
      dividendPage2.flush({
        searchresult: [{ companyId: '13616', value: 22 }],
        pagesummary: {
          totalRecords: 2,
          totalpages: 2,
          pagesize: 500,
          pageno: 2,
        },
      });

      for (const url of [
        Constants.api.CORPORATE_BONUS,
        Constants.api.CORPORATE_SPLIT,
        Constants.api.CORPORATE_RIGHTS,
      ]) {
        httpMock.expectOne((r) => r.url === url).flush(emptyPage);
      }

      expect(
        (result as { dividend: { value: number }[] }).dividend.map(
          (d) => d.value,
        ),
      ).toEqual([19, 22]);
      httpMock.verify();
    });

    it('falls back to an empty page when an endpoint errors', () => {
      let result: unknown;
      service.getCorporateActions(['13616']).subscribe((res) => {
        result = res;
      });

      httpMock
        .expectOne((r) => r.url === Constants.api.CORPORATE_DIVIDEND)
        .error(new ErrorEvent('network error'));

      const emptyPage = {
        searchresult: [],
        pagesummary: {
          totalRecords: 0,
          totalpages: 0,
          pagesize: 500,
          pageno: 1,
        },
      };
      for (const url of [
        Constants.api.CORPORATE_BONUS,
        Constants.api.CORPORATE_SPLIT,
        Constants.api.CORPORATE_RIGHTS,
      ]) {
        httpMock.expectOne((r) => r.url === url).flush(emptyPage);
      }

      expect((result as { dividend: unknown[] }).dividend).toEqual([]);
      httpMock.verify();
    });

    it('returns empty arrays without HTTP calls for no companies', () => {
      let result: unknown;
      service.getCorporateActions([]).subscribe((res) => {
        result = res;
      });

      expect(result).toEqual({
        dividend: [],
        bonus: [],
        split: [],
        rights: [],
      });
      httpMock.verify();
    });
  });
});
