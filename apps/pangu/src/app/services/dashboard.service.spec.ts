import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, throwError, timeout } from 'rxjs';

import { PeerChartData, Period } from '../models/chart';
import { Direction, ExchangeName } from '../models/market';
import { Holding, Portfolio, TransactionType } from '../models/portfolio';
import { MarketService } from './core/market.service';
import { DashboardService } from './dashboard.service';
import { PortfolioService } from './portfolio.service';

const tcsTxDate = Date.now() - 86400000 * 45;
const relianceTx1Date = Date.now() - 86400000 * 60;
const relianceTx2Date = Date.now() - 86400000 * 30;

const mockPortfolio: Portfolio = {
  holdings: [
    {
      id: 'h1',
      name: 'Reliance Industries Ltd.',
      scripCode: { nse: 'RELIANCE' },
      vendorCode: { etm: { primary: 'comp-123', chart: 'RELIANCE' } },
      details: {
        sector: { id: '1', name: 'Oil & Gas' },
        industry: { id: 'ind-1', name: 'Refineries' },
        marketCapType: 'Large Cap',
      },
      metrics: {
        nse: {
          marketCap: 1800000000000,
          faceValue: 10,
          pe: 28.5,
          pb: 3.2,
          eps: 98,
          vwap: 2775,
          dividendYield: 0.5,
          bookValue: 850,
        },
      },
      quote: {
        nse: {
          price: 2780.5,
          change: { direction: Direction.UP, percentage: 1.25, value: 35 },
          close: 2745.5,
        },
      },
      transactions: [
        {
          id: 'tx1',
          type: TransactionType.BUY,
          date: relianceTx1Date,
          quantity: 10,
          price: 2500,
          charges: 20,
        },
        {
          id: 'tx2',
          type: TransactionType.BUY,
          date: relianceTx2Date,
          quantity: 5,
          price: 2600,
          charges: 15,
        },
      ],
      quantity: 15,
      averagePrice: 2533.33,
      investment: 38035,
      marketValue: 41707.5,
      totalProfitLoss: {
        direction: Direction.UP,
        percentage: 9.65,
        value: 3672.5,
      },
    },
    {
      id: 'h2',
      name: 'TCS Ltd.',
      scripCode: { nse: 'TCS' },
      vendorCode: { etm: { primary: 'comp-456', chart: 'TCS' } },
      details: {
        sector: { id: '2', name: 'Technology' },
        industry: { id: 'ind-2', name: 'IT Services' },
        marketCapType: 'Large Cap',
      },
      metrics: {
        nse: {
          marketCap: 1200000000000,
          faceValue: 1,
          pe: 35,
          pb: 15,
          eps: 120,
          vwap: 3800,
          dividendYield: 1.2,
          bookValue: 250,
        },
      },
      quote: {
        nse: {
          price: 3850,
          change: { direction: Direction.UP, percentage: 0.8, value: 30 },
          close: 3820,
        },
      },
      transactions: [
        {
          id: 'tx3',
          type: TransactionType.BUY,
          date: tcsTxDate,
          quantity: 8,
          price: 3600,
          charges: 25,
        },
      ],
      quantity: 8,
      averagePrice: 3600,
      investment: 28825,
      marketValue: 30800,
      totalProfitLoss: {
        direction: Direction.UP,
        percentage: 6.85,
        value: 1975,
      },
    },
  ],
  investment: 66860,
  marketValue: 72507.5,
  dayProfitLoss: { direction: Direction.UP, percentage: 0.85, value: 585 },
  totalProfitLoss: { direction: Direction.UP, percentage: 8.45, value: 5647.5 },
  dayAdvance: { percentage: 100, value: 2 },
  dayDecline: { percentage: 0, value: 0 },
  totalAdvance: { percentage: 100, value: 2 },
  totalDecline: { percentage: 0, value: 0 },
};

describe('DashboardService', () => {
  let service: DashboardService;
  let mockMarketService: Partial<MarketService>;
  let mockPortfolioService: Partial<PortfolioService>;

  beforeEach(() => {
    mockMarketService = {
      getMainIndices: jest.fn().mockReturnValue(
        of([
          {
            id: '2369',
            name: 'Nifty 50',
            exchange: ExchangeName.NSE,
            vendorCode: { etm: { primary: '2369' } },
            quote: {
              value: 22000,
              change: { direction: Direction.UP, percentage: 0.5, value: 100 },
              advance: { percentage: 70, value: 35 },
              decline: { percentage: 30, value: 15 },
            },
          },
          {
            id: '2365',
            name: 'BSE Sensex',
            exchange: ExchangeName.BSE,
            vendorCode: { etm: { primary: '2365' } },
            quote: {
              value: 72000,
              change: { direction: Direction.UP, percentage: 0.4, value: 300 },
              advance: { percentage: 65, value: 25 },
              decline: { percentage: 30, value: 10 },
            },
          },
        ]),
      ),
      getIntraDayPeerChart: jest.fn().mockReturnValue(of([])),
      getHistoricPeerChart: jest.fn().mockReturnValue(of([])),
      getHistoricalChart: jest.fn().mockReturnValue(of([])),
    };

    mockPortfolioService = {
      portfolio$: of(mockPortfolio),
    };

    TestBed.configureTestingModule({
      providers: [
        DashboardService,
        { provide: MarketService, useValue: mockMarketService },
        { provide: PortfolioService, useValue: mockPortfolioService },
      ],
    });
    service = TestBed.inject(DashboardService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('kpi$', () => {
    it('should emit KPI cards with indices and portfolio data', async () => {
      const kpi = await firstValueFrom(service.kpi$.pipe(timeout(3000)));

      expect(kpi.cards.length).toBeGreaterThan(0);

      const portfolioCard = kpi.cards.find((c) => c.id === 'portfolio');
      expect(portfolioCard).toBeTruthy();
      expect(portfolioCard?.title).toBe('Portfolio (2)');
      expect(portfolioCard?.investment).toBe(66860);
      expect(portfolioCard?.sections?.map((sec) => sec.label)).toEqual(
        expect.arrayContaining(['Day', 'Total']),
      );

      const niftyCard = kpi.cards.find((c) => c.title === 'Nifty 50');
      expect(niftyCard?.value).toBe(22000);
      expect(niftyCard?.exchange).toBe(ExchangeName.NSE);
      const sensexCard = kpi.cards.find((c) => c.title === 'BSE Sensex');
      expect(sensexCard?.value).toBe(72000);
      expect(sensexCard?.exchange).toBe(ExchangeName.BSE);
    });

    it('should include both Day and Total sections in the portfolio card', async () => {
      const kpi = await firstValueFrom(service.kpi$.pipe(timeout(3000)));
      const portfolioCard = kpi.cards.find((c) => c.id === 'portfolio');
      const labels = portfolioCard?.sections?.map((sec) => sec.label);

      expect(labels).toContain('Day');
      expect(labels).toContain('Total');
    });
  });

  describe('kpi$ with empty portfolio', () => {
    beforeEach(() => {
      mockPortfolioService = {
        portfolio$: of({
          holdings: [],
          investment: 0,
          marketValue: 0,
          dayProfitLoss: { direction: Direction.UP, percentage: 0, value: 0 },
          totalProfitLoss: { direction: Direction.UP, percentage: 0, value: 0 },
          dayAdvance: { percentage: 0, value: 0 },
          dayDecline: { percentage: 0, value: 0 },
          totalAdvance: { percentage: 0, value: 0 },
          totalDecline: { percentage: 0, value: 0 },
        } as Portfolio),
      };

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          DashboardService,
          { provide: MarketService, useValue: mockMarketService },
          { provide: PortfolioService, useValue: mockPortfolioService },
        ],
      });
      service = TestBed.inject(DashboardService);
    });

    it('should only emit index cards when portfolio has no holdings', async () => {
      const kpi = await firstValueFrom(service.kpi$.pipe(timeout(3000)));

      const portfolioCards = kpi.cards.filter((c) =>
        c.id.startsWith('portfolio.'),
      );
      expect(portfolioCards.length).toBe(0);

      const indexCards = kpi.cards.filter(
        (c) => !c.id.startsWith('portfolio.'),
      );
      expect(indexCards.length).toBeGreaterThan(0);
    });
  });

  describe('getPortfolioChart', () => {
    it('should return empty array when no portfolio', async () => {
      mockPortfolioService = { portfolio$: of(null as unknown as Portfolio) };
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          DashboardService,
          {
            provide: MarketService,
            useValue: {
              getMainIndices: jest.fn().mockReturnValue(of([])),
              getIntraDayPeerChart: jest.fn().mockReturnValue(of([])),
              getHistoricPeerChart: jest.fn().mockReturnValue(of([])),
              getHistoricalChart: jest.fn().mockReturnValue(of([])),
            },
          },
          { provide: PortfolioService, useValue: mockPortfolioService },
        ],
      });
      service = TestBed.inject(DashboardService);

      const data = await firstValueFrom(
        service.getPortfolioChart(Period.ONE_DAY).pipe(timeout(3000)),
      );
      expect(data).toEqual({ portfolio: [], nifty: [], sensex: [] });
    });

    it('should emit empty chart data instead of erroring when the peer chart fetch fails', async () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          DashboardService,
          {
            provide: MarketService,
            useValue: {
              getMainIndices: jest.fn().mockReturnValue(of([])),
              getIntraDayPeerChart: jest.fn().mockReturnValue(of([])),
              getHistoricPeerChart: jest
                .fn()
                .mockReturnValue(throwError(() => new Error('down'))),
              getHistoricalChart: jest.fn().mockReturnValue(of([])),
            },
          },
          {
            provide: PortfolioService,
            useValue: { portfolio$: of(mockPortfolio) },
          },
        ],
      });
      service = TestBed.inject(DashboardService);

      const data = await firstValueFrom(
        service.getPortfolioChart(Period.ONE_WEEK).pipe(timeout(3000)),
      );
      expect(data).toEqual({ portfolio: [], nifty: [], sensex: [] });
    });

    it('should treat ONE_DAY as ONE_WEEK for the peer chart', async () => {
      const mockChartService = {
        getMainIndices: jest.fn().mockReturnValue(of([])),
        getIntraDayPeerChart: jest.fn().mockReturnValue(of([])),
        getHistoricPeerChart: jest.fn().mockReturnValue(of([])),
        getHistoricalChart: jest.fn().mockReturnValue(of([])),
      };

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          DashboardService,
          { provide: MarketService, useValue: mockChartService },
          {
            provide: PortfolioService,
            useValue: { portfolio$: of(mockPortfolio) },
          },
        ],
      });
      service = TestBed.inject(DashboardService);

      const data = await firstValueFrom(
        service.getPortfolioChart(Period.ONE_DAY).pipe(timeout(3000)),
      );
      expect(mockChartService.getIntraDayPeerChart).not.toHaveBeenCalled();
      expect(mockChartService.getHistoricPeerChart).toHaveBeenCalledWith(
        ['RELIANCE', 'TCS'],
        Period.ONE_WEEK,
      );
      expect(data.portfolio).toEqual([]);
    });

    it('should call getHistoricPeerChart for non-ONE_DAY period', async () => {
      const mockChartService = {
        getMainIndices: jest.fn().mockReturnValue(of([])),
        getIntraDayPeerChart: jest.fn().mockReturnValue(of([])),
        getHistoricPeerChart: jest.fn().mockReturnValue(of([])),
        getHistoricalChart: jest.fn().mockReturnValue(of([])),
      };

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          DashboardService,
          { provide: MarketService, useValue: mockChartService },
          {
            provide: PortfolioService,
            useValue: { portfolio$: of(mockPortfolio) },
          },
        ],
      });
      service = TestBed.inject(DashboardService);

      await firstValueFrom(
        service.getPortfolioChart(Period.ONE_MONTH).pipe(timeout(3000)),
      );
      expect(mockChartService.getHistoricPeerChart).toHaveBeenCalled();
    });

    it('should return empty array when all holdings lack chart codes', async () => {
      const holdingsWithoutChart: Holding[] = [
        {
          id: 'h3',
          name: 'No Chart Holding',
          scripCode: { nse: 'NONE' },
          vendorCode: { etm: { primary: 'comp-789' } },
          transactions: [
            {
              id: 'tx4',
              type: TransactionType.BUY,
              date: Date.now() - 86400000 * 10,
              quantity: 5,
              price: 500,
              charges: 10,
            },
          ],
          quantity: 5,
          marketValue: 2500,
        },
      ];
      const portfolioNoChart: Portfolio = {
        ...mockPortfolio,
        holdings: holdingsWithoutChart,
        investment: 2510,
        marketValue: 2500,
        dayProfitLoss: { direction: Direction.UP, percentage: 0, value: 0 },
        totalProfitLoss: { direction: Direction.UP, percentage: 0, value: 0 },
        dayAdvance: { percentage: 0, value: 0 },
        dayDecline: { percentage: 0, value: 0 },
        totalAdvance: { percentage: 0, value: 0 },
        totalDecline: { percentage: 0, value: 0 },
      };

      const mockChartService = {
        getMainIndices: jest.fn().mockReturnValue(of([])),
        getIntraDayPeerChart: jest.fn().mockReturnValue(of([])),
        getHistoricPeerChart: jest.fn().mockReturnValue(of([])),
        getHistoricalChart: jest.fn().mockReturnValue(of([])),
      };

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          DashboardService,
          { provide: MarketService, useValue: mockChartService },
          {
            provide: PortfolioService,
            useValue: { portfolio$: of(portfolioNoChart) },
          },
        ],
      });
      service = TestBed.inject(DashboardService);

      const data = await firstValueFrom(
        service.getPortfolioChart(Period.ONE_DAY).pipe(timeout(3000)),
      );
      expect(data).toEqual({ portfolio: [], nifty: [], sensex: [] });
      expect(mockChartService.getIntraDayPeerChart).not.toHaveBeenCalled();
    });

    it('should return empty array when peer chart data is empty', async () => {
      const mockChartService = {
        getMainIndices: jest.fn().mockReturnValue(of([])),
        getIntraDayPeerChart: jest
          .fn()
          .mockReturnValue(of([] as PeerChartData[])),
        getHistoricPeerChart: jest
          .fn()
          .mockReturnValue(of([] as PeerChartData[])),
        getHistoricalChart: jest.fn().mockReturnValue(of([])),
      };

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          DashboardService,
          { provide: MarketService, useValue: mockChartService },
          {
            provide: PortfolioService,
            useValue: { portfolio$: of(mockPortfolio) },
          },
        ],
      });
      service = TestBed.inject(DashboardService);

      const data = await firstValueFrom(
        service.getPortfolioChart(Period.ONE_MONTH).pipe(timeout(3000)),
      );
      expect(data).toEqual({ portfolio: [], nifty: [], sensex: [] });
    });

    it('should process peer chart data and calculate portfolio changes', async () => {
      const now = Date.now();
      const chartTs1 = now - 86400000 * 5;
      const chartTs2 = now - 86400000 * 4;
      const txDate1 = now - 86400000 * 60;
      const txDate2 = now - 86400000 * 30;
      const txDate3 = now - 86400000 * 45;

      const chartDate1 = new Date(chartTs1).toLocaleDateString('en-CA', {
        timeZone: 'Asia/Kolkata',
      });
      const chartDate2 = new Date(chartTs2).toLocaleDateString('en-CA', {
        timeZone: 'Asia/Kolkata',
      });

      const peerChartData: PeerChartData[] = [
        {
          symbol: 'RELIANCE',
          data: [
            { time: chartDate1, value: 2700 },
            { time: chartDate2, value: 2750 },
          ],
        },
        {
          symbol: 'TCS',
          data: [
            { time: chartDate1, value: 3800 },
            { time: chartDate2, value: 3850 },
          ],
        },
      ];

      const portfolioWithDates = {
        ...mockPortfolio,
        holdings: [
          {
            ...mockPortfolio.holdings[0],
            transactions: [
              {
                id: 'tx1',
                type: TransactionType.BUY,
                date: txDate1,
                quantity: 10,
                price: 2500,
                charges: 20,
              },
              {
                id: 'tx2',
                type: TransactionType.BUY,
                date: txDate2,
                quantity: 5,
                price: 2600,
                charges: 15,
              },
            ],
          },
          {
            ...mockPortfolio.holdings[1],
            transactions: [
              {
                id: 'tx3',
                type: TransactionType.BUY,
                date: txDate3,
                quantity: 8,
                price: 3600,
                charges: 25,
              },
            ],
          },
        ],
      } as Portfolio;

      const mockChartService = {
        getMainIndices: jest.fn().mockReturnValue(of([])),
        getIntraDayPeerChart: jest.fn().mockReturnValue(of(peerChartData)),
        getHistoricPeerChart: jest.fn().mockReturnValue(of(peerChartData)),
        getHistoricalChart: jest.fn().mockReturnValue(of([])),
      };

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          DashboardService,
          { provide: MarketService, useValue: mockChartService },
          {
            provide: PortfolioService,
            useValue: { portfolio$: of(portfolioWithDates) },
          },
        ],
      });
      service = TestBed.inject(DashboardService);

      const data = await firstValueFrom(
        service.getPortfolioChart(Period.ONE_MONTH).pipe(timeout(3000)),
      );

      expect(data.portfolio.length).toBe(2);
      expect(data.portfolio[0].time).toBe(chartDate1);
      expect(data.portfolio[1].time).toBe(chartDate2);
      // TWR series starts at 0%; final interval ends at live quotes:
      // (15 x 2780.5 + 8 x 3850) vs first-date value (15 x 2700 + 8 x 3800)
      expect(data.portfolio[0].value).toBe(0);
      expect(data.portfolio[1].value).toBeCloseTo(
        (72507.5 / 70900 - 1) * 100,
        6,
      );
    });

    it('should forward-fill missing peer prices in the TWR series', async () => {
      const now = Date.now();
      const chartDates = [5, 4, 3].map((daysAgo) =>
        new Date(now - 86400000 * daysAgo).toLocaleDateString('en-CA', {
          timeZone: 'Asia/Kolkata',
        }),
      );
      const peerChartData: PeerChartData[] = [
        {
          symbol: 'RELIANCE',
          data: [
            { time: chartDates[0], value: 2700 },
            { time: chartDates[1], value: 2750 },
            { time: chartDates[2], value: 2800 },
          ],
        },
        {
          // TCS is missing the middle date; its first price must carry forward
          symbol: 'TCS',
          data: [
            { time: chartDates[0], value: 3800 },
            { time: chartDates[2], value: 3900 },
          ],
        },
      ];

      const mockChartService = {
        getMainIndices: jest.fn().mockReturnValue(of([])),
        getIntraDayPeerChart: jest.fn().mockReturnValue(of(peerChartData)),
        getHistoricPeerChart: jest.fn().mockReturnValue(of(peerChartData)),
        getHistoricalChart: jest.fn().mockReturnValue(of([])),
      };

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          DashboardService,
          { provide: MarketService, useValue: mockChartService },
          {
            provide: PortfolioService,
            useValue: { portfolio$: of(mockPortfolio) },
          },
        ],
      });
      service = TestBed.inject(DashboardService);

      const data = await firstValueFrom(
        service.getPortfolioChart(Period.ONE_MONTH).pipe(timeout(3000)),
      );

      expect(data.portfolio.length).toBe(3);
      // Values: V1 = 15x2700 + 8x3800 = 70900 (TCS forward-filled onward);
      // V2 = 15x2750 + 8x3800 = 71650; final numerator at live quotes = 72507.5
      expect(data.portfolio[0].value).toBe(0);
      expect(data.portfolio[1].value).toBeCloseTo((71650 / 70900 - 1) * 100, 6);
      expect(data.portfolio[2].value).toBeCloseTo(
        ((71650 / 70900) * (72507.5 / 71650) - 1) * 100,
        6,
      );
    });

    it('should match peer symbols regardless of case and EQ suffix', async () => {
      const now = Date.now();
      const chartDates = [5, 4].map((daysAgo) =>
        new Date(now - 86400000 * daysAgo).toLocaleDateString('en-CA', {
          timeZone: 'Asia/Kolkata',
        }),
      );
      const peerChartData: PeerChartData[] = [
        {
          symbol: 'RELIANCEEQ',
          data: [
            { time: chartDates[0], value: 2700 },
            { time: chartDates[1], value: 2750 },
          ],
        },
        {
          symbol: 'tcs',
          data: [
            { time: chartDates[0], value: 3800 },
            { time: chartDates[1], value: 3850 },
          ],
        },
      ];

      const mockChartService = {
        getMainIndices: jest.fn().mockReturnValue(of([])),
        getIntraDayPeerChart: jest.fn().mockReturnValue(of(peerChartData)),
        getHistoricPeerChart: jest.fn().mockReturnValue(of(peerChartData)),
        getHistoricalChart: jest.fn().mockReturnValue(of([])),
      };

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          DashboardService,
          { provide: MarketService, useValue: mockChartService },
          {
            provide: PortfolioService,
            useValue: { portfolio$: of(mockPortfolio) },
          },
        ],
      });
      service = TestBed.inject(DashboardService);

      const data = await firstValueFrom(
        service.getPortfolioChart(Period.ONE_MONTH).pipe(timeout(3000)),
      );

      expect(data.portfolio.length).toBe(2);
      expect(data.portfolio[0].value).toBe(0);
      expect(data.portfolio[1].value).toBeCloseTo(
        (72507.5 / 70900 - 1) * 100,
        6,
      );
    });

    it('should chain the final TWR point from live quotes on previous quantities', async () => {
      const now = Date.now();
      const chartDates = [5, 3].map((daysAgo) =>
        new Date(now - 86400000 * daysAgo).toLocaleDateString('en-CA', {
          timeZone: 'Asia/Kolkata',
        }),
      );
      const peerChartData: PeerChartData[] = [
        {
          symbol: 'AAA',
          data: [
            { time: chartDates[0], value: 120 },
            { time: chartDates[1], value: 130 },
          ],
        },
        {
          symbol: 'BBB',
          data: [
            { time: chartDates[0], value: 1000 },
            { time: chartDates[1], value: 1100 },
          ],
        },
      ];
      const portfolio: Portfolio = {
        holdings: [
          {
            id: 'h1',
            name: 'AAA Co',
            scripCode: { nse: 'AAA' },
            vendorCode: { etm: { primary: 'comp-aaa', chart: 'AAA' } },
            quote: {
              // BSE-only quote exercises the live-price BSE fallback
              bse: {
                price: 150,
                change: { direction: Direction.UP, percentage: 0, value: 0 },
              },
            },
            transactions: [
              {
                id: 'tx1',
                type: TransactionType.BUY,
                date: now - 86400000 * 60,
                quantity: 10,
                price: 100,
              },
              // Bought after the last peer chart date
              {
                id: 'tx2',
                type: TransactionType.BUY,
                date: now - 86400000,
                quantity: 10,
                price: 200,
              },
            ],
            quantity: 20,
            investment: 3000,
            marketValue: 3000,
          } as Holding,
          {
            id: 'h2',
            name: 'BBB Co',
            scripCode: { nse: 'BBB' },
            vendorCode: { etm: { primary: 'comp-bbb', chart: 'BBB' } },
            quote: undefined,
            transactions: [
              {
                id: 'tx3',
                type: TransactionType.BUY,
                date: now - 86400000 * 60,
                quantity: 5,
                price: 1000,
              },
            ],
            quantity: 5,
            investment: 5000,
            marketValue: 0,
          } as Holding,
        ],
        investment: 8000,
        marketValue: 3000,
        dayProfitLoss: { direction: Direction.DOWN, percentage: 0, value: 0 },
        totalProfitLoss: {
          direction: Direction.DOWN,
          percentage: -62.5,
          value: -5000,
        },
        dayAdvance: { percentage: 0, value: 0 },
        dayDecline: { percentage: 0, value: 0 },
        totalAdvance: { percentage: 0, value: 0 },
        totalDecline: { percentage: 0, value: 0 },
      };

      const mockChartService = {
        getMainIndices: jest.fn().mockReturnValue(of([])),
        getIntraDayPeerChart: jest.fn().mockReturnValue(of(peerChartData)),
        getHistoricPeerChart: jest.fn().mockReturnValue(of(peerChartData)),
        getHistoricalChart: jest.fn().mockReturnValue(of([])),
      };

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          DashboardService,
          { provide: MarketService, useValue: mockChartService },
          {
            provide: PortfolioService,
            useValue: { portfolio$: of(portfolio) },
          },
        ],
      });
      service = TestBed.inject(DashboardService);

      const data = await firstValueFrom(
        service.getPortfolioChart(Period.ONE_MONTH).pipe(timeout(3000)),
      );

      expect(data.portfolio.length).toBe(2);
      expect(data.portfolio[0].value).toBe(0);
      // Final interval: previous quantities (AAA 10, BBB 5) at live prices
      // (AAA quote 150; BBB has no quote, falls back to final peer price
      // 1100) over the first-date value (10x120 + 5x1000 = 6200). The AAA
      // buy after the last peer date is excluded from the numerator, so
      // it cannot distort the return.
      expect(data.portfolio[1].value).toBeCloseTo(
        ((10 * 150 + 5 * 1100) / 6200 - 1) * 100,
        6,
      );
    });

    it('should return empty array when peerChartData is null or undefined', async () => {
      const mockChartService = {
        getMainIndices: jest.fn().mockReturnValue(of([])),
        getIntraDayPeerChart: jest
          .fn()
          .mockReturnValue(of(null as unknown as PeerChartData[])),
        getHistoricPeerChart: jest
          .fn()
          .mockReturnValue(of(undefined as unknown as PeerChartData[])),
        getHistoricalChart: jest.fn().mockReturnValue(of([])),
      };

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          DashboardService,
          { provide: MarketService, useValue: mockChartService },
          {
            provide: PortfolioService,
            useValue: { portfolio$: of(mockPortfolio) },
          },
        ],
      });
      service = TestBed.inject(DashboardService);

      const data = await firstValueFrom(
        service.getPortfolioChart(Period.ONE_MONTH).pipe(timeout(3000)),
      );
      expect(data).toEqual({ portfolio: [], nifty: [], sensex: [] });
    });
  });

  describe('getPortfolioChart benchmarks', () => {
    const now = Date.now();
    const chartDates = [5, 4, 3].map((daysAgo) =>
      new Date(now - 86400000 * daysAgo).toLocaleDateString('en-CA', {
        timeZone: 'Asia/Kolkata',
      }),
    );
    const peerChartData: PeerChartData[] = [
      {
        symbol: 'RELIANCE',
        data: chartDates.map((time, i) => ({ time, value: 2700 + i * 50 })),
      },
      {
        symbol: 'TCS',
        data: chartDates.map((time, i) => ({ time, value: 3800 + i * 50 })),
      },
    ];

    function createServiceWithBenchmarks(
      getHistoricalChart: (id: string) => unknown,
    ): void {
      const mockChartService = {
        getMainIndices: jest.fn().mockReturnValue(of([])),
        getIntraDayPeerChart: jest.fn().mockReturnValue(of(peerChartData)),
        getHistoricPeerChart: jest.fn().mockReturnValue(of(peerChartData)),
        getHistoricalChart: jest.fn(getHistoricalChart),
      };

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          DashboardService,
          { provide: MarketService, useValue: mockChartService },
          {
            provide: PortfolioService,
            useValue: { portfolio$: of(mockPortfolio) },
          },
        ],
      });
      service = TestBed.inject(DashboardService);
    }

    it('should align daily benchmarks onto portfolio dates and rebase to the portfolio start', async () => {
      createServiceWithBenchmarks((id) =>
        id === '2369'
          ? of([
              // Raw closes (getHistoricalChart returns unrebased values);
              // alignment converts them to % from the portfolio start
              { time: chartDates[0], value: 200 },
              { time: chartDates[1], value: 204.2 },
              { time: chartDates[2], value: 211.1 },
            ])
          : of([
              { time: chartDates[0], value: 100 },
              { time: chartDates[2], value: 125 },
            ]),
      );

      const data = await firstValueFrom(
        service.getPortfolioChart(Period.ONE_MONTH).pipe(timeout(3000)),
      );

      expect(data.portfolio.length).toBe(3);
      expect(data.nifty.map((point) => point.time)).toEqual(chartDates);
      expect(data.nifty[0].value).toBeCloseTo(0, 6);
      expect(data.nifty[1].value).toBeCloseTo((204.2 / 200 - 1) * 100, 6);
      expect(data.nifty[2].value).toBeCloseTo((211.1 / 200 - 1) * 100, 6);
      // Sensex has no middle point: forward-filled from the first date
      expect(data.sensex).toEqual([
        { time: chartDates[0], value: 0 },
        { time: chartDates[1], value: 0 },
        { time: chartDates[2], value: 25 },
      ]);
    });

    it('should hide only the failed benchmark line', async () => {
      createServiceWithBenchmarks((id) =>
        id === '2369'
          ? of([{ time: chartDates[0], value: 101 }])
          : throwError(() => new Error('benchmark failed')),
      );

      const data = await firstValueFrom(
        service.getPortfolioChart(Period.ONE_MONTH).pipe(timeout(3000)),
      );

      expect(data.portfolio.length).toBe(3);
      // The single nifty point forward-fills across the portfolio dates
      // and is then rebased to the first portfolio date (0%)
      expect(data.nifty).toEqual([
        { time: chartDates[0], value: 0 },
        { time: chartDates[1], value: 0 },
        { time: chartDates[2], value: 0 },
      ]);
      expect(data.sensex).toEqual([]);
    });

    it('should exclude mid-window purchases from the TWR return', async () => {
      const aaaPeer: PeerChartData[] = [
        {
          symbol: 'AAA',
          data: [
            { time: chartDates[0], value: 120 },
            { time: chartDates[1], value: 130 },
            { time: chartDates[2], value: 150 },
          ],
        },
      ];
      const portfolio: Portfolio = {
        holdings: [
          {
            id: 'h1',
            name: 'AAA Co',
            scripCode: { nse: 'AAA' },
            vendorCode: { etm: { primary: 'comp-aaa', chart: 'AAA' } },
            // No quote: the final live price (160) must be derived from
            // marketValue / quantity (3200 / 20)
            quote: undefined,
            transactions: [
              {
                id: 'tx1',
                type: TransactionType.BUY,
                date: now - 86400000 * 60,
                quantity: 10,
                price: 100,
              },
              {
                id: 'tx2',
                type: TransactionType.BUY,
                // On the middle chart date (midnight grid timestamp)
                date: new Date(chartDates[1]).getTime(),
                quantity: 10,
                price: 200,
              },
            ],
            quantity: 20,
            investment: 3000,
            marketValue: 3200,
          } as Holding,
          {
            // No chart symbol: must be skipped by the price lookups
            id: 'h2',
            name: 'No Chart Co',
            scripCode: {},
            vendorCode: { etm: { primary: 'comp-nochart' } },
            transactions: [],
            quantity: 0,
            investment: 0,
            marketValue: 0,
          } as Holding,
        ],
        investment: 3000,
        marketValue: 3200,
        dayProfitLoss: { direction: Direction.UP, percentage: 0, value: 0 },
        totalProfitLoss: {
          direction: Direction.UP,
          percentage: 6.67,
          value: 200,
        },
        dayAdvance: { percentage: 0, value: 0 },
        dayDecline: { percentage: 0, value: 0 },
        totalAdvance: { percentage: 0, value: 0 },
        totalDecline: { percentage: 0, value: 0 },
      };

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          DashboardService,
          {
            provide: MarketService,
            useValue: {
              getMainIndices: jest.fn().mockReturnValue(of([])),
              getHistoricPeerChart: jest.fn().mockReturnValue(of(aaaPeer)),
              getHistoricalChart: jest.fn().mockReturnValue(of([])),
            },
          },
          {
            provide: PortfolioService,
            useValue: { portfolio$: of(portfolio) },
          },
        ],
      });
      service = TestBed.inject(DashboardService);

      const data = await firstValueFrom(
        service.getPortfolioChart(Period.ONE_MONTH).pipe(timeout(3000)),
      );

      // Unitized chaining: 120 -> 130 on the original 10 shares, then
      // 130 -> live 160 on 20 shares: 1.0833 x 1.2308 - 1 = +33.33%,
      // i.e. exactly the 120 -> 160 price move. The mid-window purchase
      // at 200 creates no artificial jump.
      expect(data.portfolio.map((point) => point.value)).toEqual([
        0,
        expect.closeTo((130 / 120 - 1) * 100, 6),
        expect.closeTo(((130 / 120) * (160 / 130) - 1) * 100, 6),
      ]);
    });

    it('should restart the TWR index when the first purchase is inside the window', async () => {
      const aaaPeer: PeerChartData[] = [
        {
          symbol: 'AAA',
          data: [
            { time: chartDates[0], value: 100 },
            { time: chartDates[1], value: 110 },
            { time: chartDates[2], value: 121 },
          ],
        },
      ];
      const portfolio: Portfolio = {
        holdings: [
          {
            id: 'h1',
            name: 'AAA Co',
            scripCode: { nse: 'AAA' },
            vendorCode: { etm: { primary: 'comp-aaa', chart: 'AAA' } },
            quote: {
              nse: {
                price: 133,
                change: {
                  direction: Direction.UP,
                  percentage: 0,
                  value: 0,
                },
              },
            },
            transactions: [
              {
                id: 'tx1',
                type: TransactionType.BUY,
                // Just after the first chart date (midnight grid point),
                // so the window starts with no capital deployed
                date: new Date(chartDates[0]).getTime() + 1000,
                quantity: 10,
                price: 100,
              },
            ],
            quantity: 10,
            investment: 1000,
            marketValue: 1330,
          } as Holding,
        ],
        investment: 1000,
        marketValue: 1330,
        dayProfitLoss: { direction: Direction.UP, percentage: 0, value: 0 },
        totalProfitLoss: {
          direction: Direction.UP,
          percentage: 33,
          value: 330,
        },
        dayAdvance: { percentage: 0, value: 0 },
        dayDecline: { percentage: 0, value: 0 },
        totalAdvance: { percentage: 0, value: 0 },
        totalDecline: { percentage: 0, value: 0 },
      };

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          DashboardService,
          {
            provide: MarketService,
            useValue: {
              getMainIndices: jest.fn().mockReturnValue(of([])),
              getHistoricPeerChart: jest.fn().mockReturnValue(of(aaaPeer)),
              getHistoricalChart: jest.fn().mockReturnValue(of([])),
            },
          },
          {
            provide: PortfolioService,
            useValue: { portfolio$: of(portfolio) },
          },
        ],
      });
      service = TestBed.inject(DashboardService);

      const data = await firstValueFrom(
        service.getPortfolioChart(Period.ONE_MONTH).pipe(timeout(3000)),
      );

      // First point: no holdings yet (0%). Second point restarts the
      // index after the purchase (still 0%). Final: live 133 vs the
      // second-date value 1100 (10 x 110) = +20.909%.
      expect(data.portfolio[0].value).toBe(0);
      expect(data.portfolio[1].value).toBe(0);
      expect(data.portfolio[2].value).toBeCloseTo((1330 / 1100 - 1) * 100, 6);
    });
  });

  describe('getTotalReturnChart', () => {
    const totalReturnPeerData: PeerChartData[] = [
      {
        symbol: 'RELIANCE',
        data: [
          { time: '2024-01-01', value: 2700 },
          { time: '2024-01-02', value: 2750 },
        ],
      },
      {
        symbol: 'TCS',
        data: [
          { time: '2024-01-01', value: 3800 },
          { time: '2024-01-02', value: 3850 },
        ],
      },
    ];

    function createTotalReturnService(
      portfolioValue: Portfolio,
      peerData: PeerChartData[],
    ): {
      getIntraDayPeerChart: jest.Mock;
      getHistoricPeerChart: jest.Mock;
    } {
      const mockChartService = {
        getMainIndices: jest.fn().mockReturnValue(of([])),
        getIntraDayPeerChart: jest.fn().mockReturnValue(of(peerData)),
        getHistoricPeerChart: jest.fn().mockReturnValue(of(peerData)),
        getHistoricalChart: jest.fn().mockReturnValue(of([])),
      };

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          DashboardService,
          { provide: MarketService, useValue: mockChartService },
          {
            provide: PortfolioService,
            useValue: { portfolio$: of(portfolioValue) },
          },
        ],
      });
      service = TestBed.inject(DashboardService);

      return mockChartService;
    }

    it('should emit empty instead of erroring when the peer chart fetch fails', async () => {
      const mockChartService = createTotalReturnService(
        mockPortfolio,
        totalReturnPeerData,
      );
      mockChartService.getHistoricPeerChart.mockReturnValue(
        throwError(() => new Error('down')),
      );

      await expect(
        firstValueFrom(
          service.getTotalReturnChart(Period.ONE_WEEK).pipe(timeout(3000)),
        ),
      ).resolves.toEqual([]);
    });

    it('should return empty when there is no portfolio', async () => {
      createTotalReturnService(
        null as unknown as Portfolio,
        totalReturnPeerData,
      );

      await expect(
        firstValueFrom(
          service.getTotalReturnChart(Period.ONE_DAY).pipe(timeout(3000)),
        ),
      ).resolves.toEqual([]);
    });

    it('should treat ONE_DAY as ONE_WEEK and match the card at the final point', async () => {
      const mockChartService = createTotalReturnService(
        mockPortfolio,
        totalReturnPeerData,
      );

      const data = await firstValueFrom(
        service.getTotalReturnChart(Period.ONE_DAY).pipe(timeout(3000)),
      );

      expect(mockChartService.getIntraDayPeerChart).not.toHaveBeenCalled();
      expect(mockChartService.getHistoricPeerChart).toHaveBeenCalledWith(
        ['RELIANCE', 'TCS'],
        Period.ONE_WEEK,
      );
      expect(data).toHaveLength(2);
      expect(data[1].value).toBeCloseTo(((72507.5 - 66860) / 66860) * 100, 2);
      expect(data[1].value).toBeCloseTo(
        mockPortfolio.totalProfitLoss.percentage,
        2,
      );
    });

    it('should use the historic peer chart for non-1D periods', async () => {
      const mockChartService = createTotalReturnService(
        mockPortfolio,
        totalReturnPeerData,
      );

      const data = await firstValueFrom(
        service.getTotalReturnChart(Period.ONE_MONTH).pipe(timeout(3000)),
      );

      expect(mockChartService.getHistoricPeerChart).toHaveBeenCalledWith(
        ['RELIANCE', 'TCS'],
        Period.ONE_MONTH,
      );
      expect(data).toHaveLength(2);
    });

    it('should return empty when holdings have no chart codes', async () => {
      const portfolioNoChart: Portfolio = {
        ...mockPortfolio,
        holdings: [
          {
            ...mockPortfolio.holdings[0],
            vendorCode: { etm: { primary: 'comp-123' } },
          },
        ],
      };
      const mockChartService = createTotalReturnService(
        portfolioNoChart,
        totalReturnPeerData,
      );

      await expect(
        firstValueFrom(
          service.getTotalReturnChart(Period.ONE_MONTH).pipe(timeout(3000)),
        ),
      ).resolves.toEqual([]);
      expect(mockChartService.getHistoricPeerChart).not.toHaveBeenCalled();
    });
  });

  describe('hasHoldings$', () => {
    it('should emit true when portfolio has holdings', async () => {
      await expect(firstValueFrom(service.hasHoldings$)).resolves.toBe(true);
    });

    it('should emit false when portfolio has no holdings', async () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          DashboardService,
          {
            provide: MarketService,
            useValue: {
              getMainIndices: jest.fn().mockReturnValue(of([])),
            },
          },
          {
            provide: PortfolioService,
            useValue: { portfolio$: of({ ...mockPortfolio, holdings: [] }) },
          },
        ],
      });
      service = TestBed.inject(DashboardService);

      await expect(firstValueFrom(service.hasHoldings$)).resolves.toBe(false);
    });
  });

  describe('getPortfolioComposition', () => {
    it('should return stock weights, sector weights and market cap weights', async () => {
      const composition = await firstValueFrom(
        service.getPortfolioComposition().pipe(timeout(3000)),
      );

      expect(composition.stocks.length).toBeGreaterThan(0);
      expect(composition.weight.length).toBeGreaterThan(0);
      expect(composition.sectors.length).toBeGreaterThan(0);
      expect(composition.sectorWeights.length).toBeGreaterThan(0);
      expect(composition.marketCaps.length).toBeGreaterThan(0);
      expect(composition.marketCapWeights.length).toBeGreaterThan(0);
    });

    it('should allocate sector weights correctly', async () => {
      const composition = await firstValueFrom(
        service.getPortfolioComposition().pipe(timeout(3000)),
      );
      const oilSectorIndex = composition.sectors.indexOf('Oil & Gas');
      expect(composition.sectorWeights[oilSectorIndex]).toBeGreaterThan(0);
    });

    it('should return empty arrays when portfolio has no holdings', async () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          DashboardService,
          {
            provide: MarketService,
            useValue: { getMainIndices: jest.fn().mockReturnValue(of([])) },
          },
          {
            provide: PortfolioService,
            useValue: { portfolio$: of({ ...mockPortfolio, holdings: [] }) },
          },
        ],
      });
      service = TestBed.inject(DashboardService);

      const composition = await firstValueFrom(
        service.getPortfolioComposition().pipe(timeout(3000)),
      );
      expect(composition.stocks).toEqual([]);
      expect(composition.weight).toEqual([]);
      expect(composition.sectors).toEqual([]);
    });
  });

  describe('calculateHoldingAtDate (private)', () => {
    it('should calculate quantity and investment for BUY transactions', () => {
      const holding = {
        id: 'h1',
        name: 'RELIANCE',
        vendorCode: { etm: { chart: 'RELIANCE' } },
        transactions: [
          {
            id: 'tx1',
            type: TransactionType.BUY,
            date: 1000,
            quantity: 10,
            price: 2500,
            charges: 20,
          },
        ],
      } as unknown as Holding;

      const result = (service as any).calculateHoldingAtDate(holding, 2000);
      expect(result.quantity).toBe(10);
      expect(result.investment).toBe(10 * 2500 + 20);
    });

    it('should handle SELL transactions reducing quantity', () => {
      const holding = {
        id: 'h1',
        name: 'RELIANCE',
        vendorCode: { etm: { chart: 'RELIANCE' } },
        transactions: [
          {
            id: 'tx1',
            type: TransactionType.BUY,
            date: 1000,
            quantity: 10,
            price: 2500,
            charges: 20,
          },
          {
            id: 'tx2',
            type: TransactionType.SELL,
            date: 1500,
            quantity: 3,
            price: 2600,
            charges: 10,
          },
        ],
      } as unknown as Holding;

      const result = (service as any).calculateHoldingAtDate(holding, 2000);
      expect(result.quantity).toBe(7);
      expect(result.investment).toBe(10 * 2500 + 20 - (3 * 2600 + 10));
    });

    it('should include charges in investment calculation', () => {
      const holding = {
        id: 'h1',
        name: 'RELIANCE',
        vendorCode: { etm: { chart: 'RELIANCE' } },
        transactions: [
          {
            id: 'tx1',
            type: TransactionType.BUY,
            date: 1000,
            quantity: 10,
            price: 2500,
            charges: 50,
          },
        ],
      } as unknown as Holding;

      const result = (service as any).calculateHoldingAtDate(holding, 2000);
      expect(result.investment).toBe(10 * 2500 + 50);
    });

    it('should filter transactions after the given date', () => {
      const holding = {
        id: 'h1',
        name: 'RELIANCE',
        vendorCode: { etm: { chart: 'RELIANCE' } },
        transactions: [
          {
            id: 'tx1',
            type: TransactionType.BUY,
            date: 1000,
            quantity: 10,
            price: 2500,
            charges: 20,
          },
          {
            id: 'tx2',
            type: TransactionType.BUY,
            date: 3000,
            quantity: 5,
            price: 2600,
            charges: 15,
          },
        ],
      } as unknown as Holding;

      const result = (service as any).calculateHoldingAtDate(holding, 2000);
      expect(result.quantity).toBe(10);
      expect(result.investment).toBe(10 * 2500 + 20);
    });

    it('should handle transactions with no charges (charges undefined)', () => {
      const holding = {
        id: 'h1',
        name: 'RELIANCE',
        vendorCode: { etm: { chart: 'RELIANCE' } },
        transactions: [
          {
            id: 'tx1',
            type: TransactionType.BUY,
            date: 1000,
            quantity: 10,
            price: 2500,
          },
        ],
      } as unknown as Holding;

      const result = (service as any).calculateHoldingAtDate(holding, 2000);
      expect(result.quantity).toBe(10);
      expect(result.investment).toBe(10 * 2500);
    });

    it('should handle SELL transactions with charges', () => {
      const holding = {
        id: 'h1',
        name: 'RELIANCE',
        vendorCode: { etm: { chart: 'RELIANCE' } },
        transactions: [
          {
            id: 'tx1',
            type: TransactionType.BUY,
            date: 1000,
            quantity: 10,
            price: 2500,
            charges: 20,
          },
          {
            id: 'tx2',
            type: TransactionType.SELL,
            date: 1500,
            quantity: 10,
            price: 2600,
            charges: 15,
          },
        ],
      } as unknown as Holding;

      const result = (service as any).calculateHoldingAtDate(holding, 2000);
      expect(result.quantity).toBe(0);
      expect(result.investment).toBe(10 * 2500 + 20 - (10 * 2600 + 15));
    });
  });

  describe('TWRR observables', () => {
    beforeEach(() => {
      const daysAgo = (n: number): string =>
        new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
      (mockMarketService.getHistoricPeerChart as jest.Mock).mockReturnValue(
        of([
          {
            symbol: 'RELIANCE',
            data: [
              { time: daysAgo(50), value: 100 },
              { time: daysAgo(10), value: 110 },
            ],
          },
        ]),
      );
    });

    it('computes per-holding TWRR keyed by company id', async () => {
      const twrrs = await firstValueFrom(
        service.getHoldingTwrrs$().pipe(timeout(3000)),
      );
      // Final interval ends at the live quote (2780.5 vs peer 100): 10×2780.5/1000 − 1.
      expect(twrrs.get('comp-123')).toBeCloseTo(26.805);
    });

    it('returns undefined portfolio TWRR for a portfolio younger than 30 days', async () => {
      const original = mockPortfolio.holdings;
      (mockPortfolio as { holdings: unknown[] }).holdings = [
        {
          ...original[0],
          transactions: [
            {
              ...original[0].transactions[0],
              date: Date.now() - 5 * 86400000,
            },
          ],
        },
      ];
      try {
        const twrr = await firstValueFrom(
          service.getPortfolioTwrr$().pipe(timeout(3000)),
        );
        expect(twrr).toBeUndefined();

        const twrrs = await firstValueFrom(
          service.getHoldingTwrrs$().pipe(timeout(3000)),
        );
        // Per-holding TWRR is still computed (its <30d suppression is a
        // display-layer rule); only the portfolio figure is withheld.
        expect(twrrs.has('comp-123')).toBe(true);
      } finally {
        (mockPortfolio as { holdings: unknown[] }).holdings = original;
      }
    });

    it('computes portfolio TWRR', async () => {
      const twrr = await firstValueFrom(
        service.getPortfolioTwrr$().pipe(timeout(3000)),
      );
      expect(twrr).toBeCloseTo(26.805);
    });

    it('returns undefined when no holding has a chart symbol', async () => {
      const original = mockPortfolio.holdings;
      (mockPortfolio as { holdings: unknown[] }).holdings = [
        { vendorCode: { etm: {} }, transactions: [] },
      ];
      try {
        const twrr = await firstValueFrom(
          service.getPortfolioTwrr$().pipe(timeout(3000)),
        );
        expect(twrr).toBeUndefined();
        const twrrs = await firstValueFrom(
          service.getHoldingTwrrs$().pipe(timeout(3000)),
        );
        expect(twrrs.size).toBe(0);
      } finally {
        (mockPortfolio as { holdings: unknown[] }).holdings = original;
      }
    });

    it('falls back to undefined when the peer chart fetch fails', async () => {
      (mockMarketService.getHistoricPeerChart as jest.Mock).mockReturnValue(
        throwError(() => new Error('down')),
      );
      const twrr = await firstValueFrom(
        service.getPortfolioTwrr$().pipe(timeout(3000)),
      );
      expect(twrr).toBeUndefined();
    });

    it('skips holdings without a peer series', async () => {
      const original = mockPortfolio.holdings;
      (mockPortfolio as { holdings: unknown[] }).holdings = [
        {
          ...original[0],
          vendorCode: { etm: { primary: 'no-peer', chart: 'NOPE' } },
        },
        { vendorCode: { etm: {} }, transactions: original[0].transactions },
        { vendorCode: { etm: { primary: 'no-tx', chart: 'NOTX' } } },
      ];
      try {
        const twrrs = await firstValueFrom(
          service.getHoldingTwrrs$().pipe(timeout(3000)),
        );
        expect(twrrs.size).toBe(0);
      } finally {
        (mockPortfolio as { holdings: unknown[] }).holdings = original;
      }
    });

    it('kpi$ TWRR card points down for negative TWRR', async () => {
      const daysAgo = (n: number): string =>
        new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
      (mockMarketService.getHistoricPeerChart as jest.Mock).mockReturnValue(
        of([
          {
            symbol: 'RELIANCE',
            data: [
              { time: daysAgo(50), value: 3000 },
              { time: daysAgo(10), value: 2900 },
            ],
          },
        ]),
      );
      const kpi = await firstValueFrom(service.kpi$.pipe(timeout(3000)));
      const section = kpi.cards
        .find((c) => c.id === 'portfolio')
        ?.sections?.find((sec) => sec.label === 'TWRR (5Y)');
      expect(section?.change?.direction).toBe(Direction.DOWN);
      expect(section?.change?.percentage).toBeLessThan(0);
    });

    it('returns empty TWRR when the peer chart has no data', async () => {
      (mockMarketService.getHistoricPeerChart as jest.Mock).mockReturnValue(
        of([]),
      );
      const twrrs = await firstValueFrom(
        service.getHoldingTwrrs$().pipe(timeout(3000)),
      );
      expect(twrrs.size).toBe(0);
      const twrr = await firstValueFrom(
        service.getPortfolioTwrr$().pipe(timeout(3000)),
      );
      expect(twrr).toBeUndefined();
    });

    it('returns empty TWRR map when peer series have no points', async () => {
      (mockMarketService.getHistoricPeerChart as jest.Mock).mockReturnValue(
        of([{ symbol: 'RELIANCE', data: [] }]),
      );
      const twrrs = await firstValueFrom(
        service.getHoldingTwrrs$().pipe(timeout(3000)),
      );
      expect(twrrs.size).toBe(0);
    });

    it('kpi$ includes a TWRR card when computable', async () => {
      const kpi = await firstValueFrom(service.kpi$.pipe(timeout(3000)));
      const section = kpi.cards
        .find((c) => c.id === 'portfolio')
        ?.sections?.find((sec) => sec.label === 'TWRR (5Y)');
      expect(section).toBeTruthy();
      expect(section?.change?.percentage).toBeCloseTo(2680.5);
    });
  });

  describe('kpi$ xirr card', () => {
    it('includes an XIRR card when portfolio xirr is defined', async () => {
      (mockPortfolio as unknown as { xirr?: number }).xirr = 0.25;
      try {
        const kpi = await firstValueFrom(service.kpi$.pipe(timeout(3000)));
        const section = kpi.cards
          .find((c) => c.id === 'portfolio')
          ?.sections?.find((sec) => sec.label === 'XIRR');
        expect(section).toBeTruthy();
        expect(section?.change?.percentage).toBe(25);
      } finally {
        delete (mockPortfolio as unknown as { xirr?: number }).xirr;
      }
    });

    it('omits the XIRR card when xirr is undefined', async () => {
      const kpi = await firstValueFrom(service.kpi$.pipe(timeout(3000)));
      expect(
        kpi.cards.some((c) => c.sections?.some((sec) => sec.label === 'XIRR')),
      ).toBe(false);
    });
  });

  describe('calculatePortfolioChangeAtDate (private)', () => {
    const buyHolding = {
      id: 'h1',
      name: 'RELIANCE',
      vendorCode: { etm: { chart: 'RELIANCE' } },
      transactions: [
        {
          id: 'tx1',
          type: TransactionType.BUY,
          date: 1000,
          quantity: 10,
          price: 2500,
          charges: 0,
        },
      ],
    } as unknown as Holding;

    it('values holdings at the given date prices', () => {
      const result = (service as any).calculatePortfolioChangeAtDate(
        [buyHolding],
        2000,
        new Map([['RELIANCE', 2600]]),
      );
      expect(result).toBeCloseTo(4);
    });

    it('counts investment but no value when the symbol is missing', () => {
      const noSymbol = {
        ...buyHolding,
        vendorCode: { etm: {} },
      } as unknown as Holding;
      const result = (service as any).calculatePortfolioChangeAtDate(
        [noSymbol],
        2000,
        new Map([['RELIANCE', 2600]]),
      );
      expect(result).toBe(-100);
    });

    it('falls back to zero price when the symbol is absent from the map', () => {
      const result = (service as any).calculatePortfolioChangeAtDate(
        [buyHolding],
        2000,
        new Map(),
      );
      expect(result).toBe(-100);
    });

    it('returns 0 when nothing was held at the date', () => {
      const result = (service as any).calculatePortfolioChangeAtDate(
        [buyHolding],
        500,
        new Map([['RELIANCE', 2600]]),
      );
      expect(result).toBe(0);
    });
  });

  describe('getPortfolioComposition entries', () => {
    it('includes rupees, secondary text and counts per entry', async () => {
      const composition = await firstValueFrom(
        service.getPortfolioComposition().pipe(timeout(3000)),
      );
      expect(composition.stockEntries?.length).toBeGreaterThan(0);
      expect(composition.stockEntries?.[0].valueInr).toBeGreaterThan(0);
      expect(composition.sectorEntries?.[0].secondary).toContain('stocks');
      expect(composition.marketCapEntries?.[0].count).toBeGreaterThan(0);
      expect(composition.marketCapEntries?.[0].secondary).toContain('stocks');
    });
  });

  describe('calculatePortfolioWeight (private)', () => {
    it('should sort holdings by marketValue descending', () => {
      const holdings = [
        { name: 'Small', marketValue: 100 } as Holding,
        { name: 'Large', marketValue: 500 } as Holding,
        { name: 'Medium', marketValue: 300 } as Holding,
      ];

      const result = (service as any).calculatePortfolioWeight(holdings, 900);
      expect(result.stocks).toEqual(['Large', 'Medium', 'Small']);
      expect(result.weight[0]).toBeCloseTo((500 / 900) * 100, 2);
      expect(result.weight[1]).toBeCloseTo((300 / 900) * 100, 2);
      expect(result.weight[2]).toBeCloseTo((100 / 900) * 100, 2);
    });

    it('should filter out holdings with zero or negative marketValue', () => {
      const holdings = [
        { name: 'Valid', marketValue: 400 } as Holding,
        { name: 'Zero', marketValue: 0 } as Holding,
        { name: 'Negative', marketValue: -100 } as Holding,
        { name: 'Another Valid', marketValue: 600 } as Holding,
      ];

      const result = (service as any).calculatePortfolioWeight(holdings, 1000);
      expect(result.stocks).toEqual(['Another Valid', 'Valid']);
      expect(result.stocks).not.toContain('Zero');
      expect(result.stocks).not.toContain('Negative');
    });

    it('should return 0 weight for holding with undefined/null marketValue', () => {
      const holdings = [
        { name: 'Undefined', marketValue: undefined } as unknown as Holding,
        { name: 'Valid', marketValue: 500 } as unknown as Holding,
      ];

      const result = (service as any).calculatePortfolioWeight(holdings, 500);
      expect(result.stocks).toEqual(['Valid']);
      expect(result.stocks).not.toContain('Undefined');
    });
  });

  describe('top-5 composition with Others', () => {
    it('keeps top 5 stocks and aggregates the rest into Others', () => {
      const holdings = [700, 600, 500, 400, 300, 200, 100].map(
        (marketValue, i) => ({ name: `S${i + 1}`, marketValue }) as Holding,
      );
      const result = (service as any).calculatePortfolioWeight(holdings, 2800);
      expect(result.stocks).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'Others']);
      expect(result.weight[5]).toBeCloseTo(((200 + 100) / 2800) * 100, 2);
      expect(result.others).toEqual([
        expect.objectContaining({
          label: 'S6',
          value: expect.closeTo((200 / 2800) * 100, 2),
        }),
        expect.objectContaining({
          label: 'S7',
          value: expect.closeTo((100 / 2800) * 100, 2),
        }),
      ]);
    });

    it('keeps top 5 sectors and aggregates the rest into Others', () => {
      const holdings = [600, 500, 400, 300, 200, 100].map(
        (marketValue, i) =>
          ({
            name: `H${i + 1}`,
            marketValue,
            details: { sector: { id: String(i), name: `Sector${i + 1}` } },
          }) as unknown as Holding,
      );
      const result = (service as any).calculateSectorWeight(holdings, 2100);
      expect(result.sectors).toEqual([
        'Sector1',
        'Sector2',
        'Sector3',
        'Sector4',
        'Sector5',
        'Others',
      ]);
      expect(result.others).toHaveLength(1);
      expect(result.others[0].label).toBe('Sector6');
    });
  });

  describe('calculateSectorWeight (private)', () => {
    it('should aggregate multiple holdings in same sector', () => {
      const holdings = [
        {
          name: 'H1',
          marketValue: 600,
          details: { sector: { id: '2', name: 'Technology' } },
        } as Holding,
        {
          name: 'H2',
          marketValue: 200,
          details: { sector: { id: '2', name: 'Technology' } },
        } as Holding,
        {
          name: 'H3',
          marketValue: 200,
          details: { sector: { id: '1', name: 'Oil & Gas' } },
        } as Holding,
      ];

      const result = (service as any).calculateSectorWeight(holdings, 1000);
      expect(result.sectors).toEqual(['Technology', 'Oil & Gas']);
      expect(result.weights[0]).toBeCloseTo(80, 2);
      expect(result.weights[1]).toBeCloseTo(20, 2);
    });

    it('should use Unknown for holdings without sector details', () => {
      const holdings = [
        {
          name: 'H1',
          marketValue: 300,
          details: { sector: { id: '2', name: 'Technology' } },
        } as Holding,
        { name: 'H2', marketValue: 200 } as Holding,
      ];

      const result = (service as any).calculateSectorWeight(holdings, 500);
      expect(result.sectors).toContain('Unknown');
      expect(result.sectors).toContain('Technology');
    });

    it('should skip holdings with zero or negative marketValue', () => {
      const holdings = [
        {
          name: 'H1',
          marketValue: 400,
          details: { sector: { id: '2', name: 'Technology' } },
        } as Holding,
        {
          name: 'H2',
          marketValue: 0,
          details: { sector: { id: '1', name: 'Oil & Gas' } },
        } as Holding,
        {
          name: 'H3',
          marketValue: -100,
          details: { sector: { id: '3', name: 'Energy' } },
        } as Holding,
      ];

      const result = (service as any).calculateSectorWeight(holdings, 400);
      expect(result.sectors).toEqual(['Technology']);
      expect(result.weights[0]).toBeCloseTo(100, 2);
    });

    it('should sort sectors by total market value descending', () => {
      const holdings = [
        {
          name: 'H1',
          marketValue: 100,
          details: { sector: { id: '4', name: 'Small' } },
        } as Holding,
        {
          name: 'H2',
          marketValue: 500,
          details: { sector: { id: '5', name: 'Large' } },
        } as Holding,
        {
          name: 'H3',
          marketValue: 200,
          details: { sector: { id: '6', name: 'Medium' } },
        } as Holding,
      ];

      const result = (service as any).calculateSectorWeight(holdings, 800);
      expect(result.sectors).toEqual(['Large', 'Medium', 'Small']);
    });
  });

  describe('calculateMarketCapWeight (private)', () => {
    it('should aggregate multiple market cap types', () => {
      const holdings = [
        {
          name: 'H1',
          marketValue: 600,
          details: { marketCapType: 'Large Cap' },
        } as Holding,
        {
          name: 'H2',
          marketValue: 300,
          details: { marketCapType: 'Mid Cap' },
        } as Holding,
        {
          name: 'H3',
          marketValue: 100,
          details: { marketCapType: 'Small Cap' },
        } as Holding,
      ];

      const result = (service as any).calculateMarketCapWeight(holdings, 1000);
      expect(result.marketCaps).toEqual(['Large Cap', 'Mid Cap', 'Small Cap']);
      expect(result.weights[0]).toBeCloseTo(60, 2);
      expect(result.weights[1]).toBeCloseTo(30, 2);
      expect(result.weights[2]).toBeCloseTo(10, 2);
    });

    it('should use Not Classified for holdings without market cap type', () => {
      const holdings = [
        {
          name: 'H1',
          marketValue: 400,
          details: { marketCapType: 'Large Cap' },
        } as Holding,
        { name: 'H2', marketValue: 200 } as Holding,
        { name: 'H3', marketValue: 300 } as Holding,
      ];

      const result = (service as any).calculateMarketCapWeight(holdings, 900);
      expect(result.marketCaps).toContain('Not Classified');
      expect(result.marketCaps).toContain('Large Cap');
    });

    it('should skip holdings with zero or negative marketValue', () => {
      const holdings = [
        {
          name: 'H1',
          marketValue: 500,
          details: { marketCapType: 'Large Cap' },
        } as Holding,
        {
          name: 'H2',
          marketValue: 0,
          details: { marketCapType: 'Mid Cap' },
        } as Holding,
        {
          name: 'H3',
          marketValue: -100,
          details: { marketCapType: 'Small Cap' },
        } as Holding,
      ];

      const result = (service as any).calculateMarketCapWeight(holdings, 500);
      expect(result.marketCaps).toEqual(['Large Cap']);
      expect(result.weights[0]).toBeCloseTo(100, 2);
    });

    it('should sort caps by total market value descending', () => {
      const holdings = [
        {
          name: 'H1',
          marketValue: 200,
          details: { marketCapType: 'Small' },
        } as Holding,
        {
          name: 'H2',
          marketValue: 500,
          details: { marketCapType: 'Large' },
        } as Holding,
        {
          name: 'H3',
          marketValue: 300,
          details: { marketCapType: 'Medium' },
        } as Holding,
      ];

      const result = (service as any).calculateMarketCapWeight(holdings, 1000);
      expect(result.marketCaps).toEqual(['Large', 'Medium', 'Small']);
    });

    it('should use Not Classified for holdings without marketCapType in details', () => {
      const holdings = [
        {
          name: 'H1',
          marketValue: 300,
          details: { sector: { id: '7', name: 'Finance' } },
        } as unknown as Holding,
      ];

      const result = (service as any).calculateMarketCapWeight(holdings, 300);
      expect(result.marketCaps).toEqual(['Not Classified']);
      expect(result.weights[0]).toBeCloseTo(100, 2);
    });
  });
});
