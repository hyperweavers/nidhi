import { Injectable, inject } from '@angular/core';
import {
  Observable,
  catchError,
  combineLatest,
  distinctUntilChanged,
  forkJoin,
  map,
  of,
  shareReplay,
  switchMap,
} from 'rxjs';

import { Constants } from '../constants';
import {
  ChartCategory,
  ChartData,
  PeerChartData,
  Period,
  PortfolioPerformanceChartData,
} from '../models/chart';
import { Index } from '../models/index';
import { Kpi, KpiCard } from '../models/kpi';
import { INDICES } from '../models/market';
import { Holding, Portfolio, TransactionType } from '../models/portfolio';
import { MarketUtils } from '../utils/market.utils';
import { MarketService } from './core/market.service';
import { PortfolioService } from './portfolio.service';

@Injectable({
  providedIn: 'root',
})
export class DashboardService {
  private marketService = inject(MarketService);
  private portfolioService = inject(PortfolioService);

  public kpi$: Observable<Kpi>;
  public hasHoldings$: Observable<boolean>;

  constructor() {
    this.hasHoldings$ = this.portfolioService.portfolio$.pipe(
      map((portfolio) => (portfolio?.holdings?.length ?? 0) > 0),
      distinctUntilChanged(),
    );
    this.kpi$ = combineLatest([
      this.marketService.getMainIndices().pipe(shareReplay(1)),
      this.portfolioService.portfolio$,
    ]).pipe(
      map(([indices, portfolio]: [Index[], Portfolio]) => ({
        cards: [
          ...(portfolio.holdings.length > 0
            ? [
                {
                  id: 'portfolio.day',
                  title: 'Portfolio',
                  subtitle: 'Day',
                  value: portfolio.marketValue,
                  change: portfolio.dayProfitLoss,
                  advance: portfolio.dayAdvance,
                  decline: portfolio.dayDecline,
                  routeLink: Constants.routes.PORTFOLIO,
                },
                {
                  id: 'portfolio.total',
                  title: 'Portfolio',
                  subtitle: 'Total',
                  value: portfolio.marketValue,
                  change: portfolio.totalProfitLoss,
                  advance: portfolio.totalAdvance,
                  decline: portfolio.totalDecline,
                  routeLink: Constants.routes.PORTFOLIO,
                },
              ]
            : []),
          ...indices.map((index): KpiCard => ({
            id: index.id,
            title: index.name,
            value: index.quote?.value,
            change: index.quote?.change,
            advance: index.quote?.advance,
            decline: index.quote?.decline,
            routeLink: `${Constants.routes.INDICES}/${index.exchange}/${index.id}`,
          })),
        ],
      })),
    );
  }

  public getPortfolioChart(
    period: Period,
  ): Observable<PortfolioPerformanceChartData> {
    const emptyChartData: PortfolioPerformanceChartData = {
      portfolio: [],
      nifty: [],
      sensex: [],
    };

    return this.portfolioService.portfolio$.pipe(
      switchMap((portfolio) => {
        if (!portfolio?.holdings.length) return of(emptyChartData);
        const { holdings } = portfolio;
        const symbols = holdings
          .map((holding) => holding.vendorCode.etm.chart)
          .filter((code) => !!code) as string[];

        if (!symbols.length) return of(emptyChartData);

        // 1D is no longer offered by the dashboard chart; treat it as
        // the shortest supported window defensively.
        const effectivePeriod =
          period === Period.ONE_DAY ? Period.ONE_WEEK : period;

        const portfolioSeries$ = this.marketService
          .getHistoricPeerChart(symbols, effectivePeriod)
          .pipe(
            map((peerChartData) =>
              this.calculatePortfolioSeries(holdings, peerChartData),
            ),
          );

        const niftyId =
          INDICES.nse.find((index) => index.main === true)?.etm.id ?? '';
        const sensexId =
          INDICES.bse.find((index) => index.main === true)?.etm.id ?? '';

        return forkJoin({
          portfolio: portfolioSeries$,
          nifty: this.getBenchmarkSeries$(niftyId),
          sensex: this.getBenchmarkSeries$(sensexId),
        }).pipe(
          map(({ portfolio: portfolioSeries, nifty, sensex }) => ({
            portfolio: portfolioSeries,
            // Benchmarks are always fetched for the full 5 years and
            // clipped onto the portfolio window by alignment.
            nifty: this.alignBenchmarkSeries(nifty, portfolioSeries),
            sensex: this.alignBenchmarkSeries(sensex, portfolioSeries),
          })),
        );
      }),
    );
  }

  /**
   * Original total-return series: at each date, the profit/loss % on
   * money invested up to that date (not rebased to the window start).
   * The final point uses current holdings marketValue/investment so
   * it matches the Portfolio Total card by construction.
   */
  public getTotalReturnChart(period: Period): Observable<ChartData[]> {
    return this.portfolioService.portfolio$.pipe(
      switchMap((portfolio) => {
        if (!portfolio?.holdings.length) return of([]);
        const { holdings } = portfolio;
        const symbols = holdings
          .map((holding) => holding.vendorCode.etm.chart)
          .filter((code) => !!code) as string[];

        if (!symbols.length) return of([]);

        // 1D is no longer offered; treat it as the shortest window.
        const effectivePeriod =
          period === Period.ONE_DAY ? Period.ONE_WEEK : period;

        return this.marketService
          .getHistoricPeerChart(symbols, effectivePeriod)
          .pipe(
            map((peerChartData) =>
              this.calculateTotalReturnSeries(holdings, peerChartData),
            ),
          );
      }),
    );
  }

  private calculateTotalReturnSeries(
    holdings: Holding[],
    peerChartData: PeerChartData[],
  ): ChartData[] {
    if (!peerChartData?.length) return [];

    const dateSet = new Set<string>();
    peerChartData.forEach((peer) => {
      peer.data.forEach((point) => {
        dateSet.add(String(point.time));
      });
    });

    const dates = Array.from(dateSet)
      .sort((a, b) => {
        const dateA = new Date(a).getTime();
        const dateB = new Date(b).getTime();
        return dateA - dateB;
      })
      .map((dateStr) => new Date(dateStr).getTime());

    const series = peerChartData.map((peer) => ({
      symbol: MarketUtils.normalizeChartSymbol(peer.symbol),
      points: [...peer.data]
        .sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime())
        .map((point) => ({
          timestamp: new Date(point.time).getTime(),
          value: point.value,
        })),
    }));
    const pointers = series.map(() => -1);

    return dates.map((dateTimestamp, dateIndex) => {
      const priceMap = new Map<string, number>();

      series.forEach((peerSeries, seriesIndex) => {
        let pointer = pointers[seriesIndex];

        while (
          pointer + 1 < peerSeries.points.length &&
          peerSeries.points[pointer + 1].timestamp <= dateTimestamp
        ) {
          pointer++;
        }
        pointers[seriesIndex] = pointer;

        if (pointer >= 0) {
          priceMap.set(peerSeries.symbol, peerSeries.points[pointer].value);
        }
      });

      return {
        time: new Date(dateTimestamp).toLocaleDateString('en-CA', {
          timeZone: 'Asia/Kolkata',
        }),
        value:
          dateIndex === dates.length - 1
            ? this.calculateCurrentPortfolioChange(holdings)
            : this.calculatePortfolioChangeAtDate(
                holdings,
                dateTimestamp,
                priceMap,
              ),
      };
    });
  }

  private calculateCurrentPortfolioChange(holdings: Holding[]): number {
    let portfolioMarketValue = 0;
    let portfolioInvestment = 0;

    holdings.forEach((holding) => {
      if ((holding.quantity || 0) > 0) {
        portfolioInvestment += holding.investment || 0;
        portfolioMarketValue += holding.marketValue || 0;
      }
    });

    return portfolioInvestment > 0
      ? ((portfolioMarketValue - portfolioInvestment) / portfolioInvestment) *
          100
      : 0;
  }

  private calculatePortfolioChangeAtDate(
    holdings: Holding[],
    dateTimestamp: number,
    priceMap: Map<string, number>,
  ): number {
    let portfolioMarketValue = 0;
    let portfolioInvestment = 0;

    holdings.forEach((holding) => {
      const { quantity, investment } = this.calculateHoldingAtDate(
        holding,
        dateTimestamp,
      );

      if (quantity > 0) {
        const holdingSymbol = holding.vendorCode.etm.chart;
        if (holdingSymbol) {
          const price =
            priceMap.get(MarketUtils.normalizeChartSymbol(holdingSymbol)) || 0;
          portfolioMarketValue += price * quantity;
        }

        // Match the portfolio card: count investment only while held, so
        // sold-out holdings drop out of the denominator after their exit.
        portfolioInvestment += investment;
      }
    });

    return portfolioInvestment > 0
      ? ((portfolioMarketValue - portfolioInvestment) / portfolioInvestment) *
          100
      : 0;
  }

  private calculatePortfolioSeries(
    holdings: Holding[],
    peerChartData: PeerChartData[],
  ): ChartData[] {
    if (!peerChartData?.length) return [];

    // Get all unique dates from the peer chart data
    const dateSet = new Set<string>();
    peerChartData.forEach((peer) => {
      peer.data.forEach((point) => {
        dateSet.add(String(point.time));
      });
    });

    const dates = Array.from(dateSet)
      .sort((a, b) => {
        const dateA = new Date(a).getTime();
        const dateB = new Date(b).getTime();
        return dateA - dateB;
      })
      .map((dateStr) => new Date(dateStr).getTime());

    // Peer series may miss dates and arrive unsorted; sort each
    // series once and forward-fill the last known price per date.
    const series = peerChartData.map((peer) => ({
      symbol: MarketUtils.normalizeChartSymbol(peer.symbol),
      points: [...peer.data]
        .sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime())
        .map((point) => ({
          timestamp: new Date(point.time).getTime(),
          value: point.value,
        })),
    }));
    const pointers = series.map(() => -1);

    // Time-weighted return (TWR) index over the peer dates: each
    // interval's return values the *previous* date's quantities at the
    // current date's prices, so buys/sells inside the window do not
    // distort the return. The series is plotted as % from the window
    // start, on the same basis as the benchmark period returns.
    let indexValue = 100;
    let prevValue: number | undefined;
    let prevQuantities: number[] = [];

    return dates.map((dateTimestamp, dateIndex) => {
      const priceMap = new Map<string, number>();

      series.forEach((peerSeries, seriesIndex) => {
        let pointer = pointers[seriesIndex];

        while (
          pointer + 1 < peerSeries.points.length &&
          peerSeries.points[pointer + 1].timestamp <= dateTimestamp
        ) {
          pointer++;
        }
        pointers[seriesIndex] = pointer;

        if (pointer >= 0) {
          priceMap.set(peerSeries.symbol, peerSeries.points[pointer].value);
        }
      });

      const isFinalDate = dateIndex === dates.length - 1;
      const quantities = holdings.map(
        (holding) =>
          this.calculateHoldingAtDate(holding, dateTimestamp).quantity,
      );
      const valueAtDate = holdings.reduce((sum, holding, holdingIndex) => {
        const symbol = holding.vendorCode.etm.chart;
        const price = symbol
          ? (priceMap.get(MarketUtils.normalizeChartSymbol(symbol)) ?? 0)
          : 0;

        return sum + quantities[holdingIndex] * price;
      }, 0);

      let displayValue: number;

      if (prevValue === undefined) {
        displayValue = 0;
      } else if (prevValue > 0) {
        // The final interval ends at live quotes instead of the last
        // peer prices, falling back to peer prices when a live quote
        // is unavailable for a holding.
        const numerator = holdings.reduce((sum, holding, holdingIndex) => {
          const symbol = holding.vendorCode.etm.chart;
          if (!symbol) return sum;

          const normalizedSymbol = MarketUtils.normalizeChartSymbol(symbol);
          const price = isFinalDate
            ? (this.getLivePrice(holding) ??
              priceMap.get(normalizedSymbol) ??
              0)
            : (priceMap.get(normalizedSymbol) ?? 0);

          return sum + prevQuantities[holdingIndex] * price;
        }, 0);

        indexValue *= numerator / prevValue;
        displayValue = indexValue - 100;
      } else {
        // Restart the index when the previous date held no capital
        // (e.g. the first purchase happens inside the window).
        indexValue = 100;
        displayValue = 0;
      }

      prevValue = valueAtDate;
      prevQuantities = quantities;

      return {
        time: new Date(dateTimestamp).toLocaleDateString('en-CA', {
          timeZone: 'Asia/Kolkata',
        }),
        value: displayValue,
      };
    });
  }

  private getLivePrice(holding: Holding): number | undefined {
    const quote = holding.quote?.nse ?? holding.quote?.bse;

    if (quote?.price && quote.price > 0) {
      return quote.price;
    }

    const quantity = holding.quantity || 0;

    return quantity > 0 && holding.marketValue && holding.marketValue > 0
      ? holding.marketValue / quantity
      : undefined;
  }

  private benchmarkSeriesCache = new Map<string, Observable<ChartData[]>>();

  /**
   * Benchmarks are always fetched for the full 5 years (like the stock
   * page chart) and cached for the session; alignment clips them to
   * whichever window the portfolio series covers, so period switches
   * do not refetch. A failed fetch hides only that line.
   */
  private getBenchmarkSeries$(indexId: string): Observable<ChartData[]> {
    const cached = this.benchmarkSeriesCache.get(indexId);

    if (cached) {
      return cached;
    }

    const series$ = indexId
      ? this.marketService
          .getHistoricalChart(indexId, ChartCategory.INDEX)
          .pipe(
            catchError(() => of([])),
            shareReplay(1),
          )
      : of([]);

    this.benchmarkSeriesCache.set(indexId, series$);

    return series$;
  }

  /**
   * Forward-fill a (full-history, raw-close) benchmark series onto
   * the portfolio series' timestamps — clipping it to the portfolio
   * window — and convert it to % change from the portfolio's first
   * date.
   */
  private alignBenchmarkSeries(
    benchmark: ChartData[],
    portfolio: ChartData[],
  ): ChartData[] {
    if (!benchmark.length || !portfolio.length) {
      return [];
    }

    const sorted = [...benchmark].sort(
      (a, b) => new Date(a.time).getTime() - new Date(b.time).getTime(),
    );
    let pointer = -1;

    const aligned = portfolio.reduce<ChartData[]>((aligned, point) => {
      const timestamp = new Date(point.time).getTime();

      while (
        pointer + 1 < sorted.length &&
        new Date(sorted[pointer + 1].time).getTime() <= timestamp
      ) {
        pointer++;
      }

      if (pointer >= 0) {
        aligned.push({ time: point.time, value: sorted[pointer].value });
      }

      return aligned;
    }, []);

    // Convert the raw closes to % change from the portfolio's first
    // date (0% there) to share the portfolio TWR index's basis.
    const baseline = aligned[0]?.value;

    if (baseline === undefined || baseline <= 0) {
      return [];
    }

    return aligned.map((point) => ({
      time: point.time,
      value: (point.value / baseline - 1) * 100,
    }));
  }

  public getPortfolioComposition(): Observable<{
    weight: number[];
    stocks: string[];
    sectors: string[];
    sectorWeights: number[];
    marketCaps: string[];
    marketCapWeights: number[];
  }> {
    return this.portfolioService.portfolio$.pipe(
      map((portfolio) => {
        if (portfolio?.holdings.length > 0) {
          const { holdings, marketValue } = portfolio;
          const stockWeights = this.calculatePortfolioWeight(
            holdings,
            marketValue,
          );
          const sectorWeights = this.calculateSectorWeight(
            holdings,
            marketValue,
          );
          const marketCapWeights = this.calculateMarketCapWeight(
            holdings,
            marketValue,
          );

          return {
            ...stockWeights,
            sectors: sectorWeights.sectors,
            sectorWeights: sectorWeights.weights,
            marketCaps: marketCapWeights.marketCaps,
            marketCapWeights: marketCapWeights.weights,
          };
        }
        return {
          weight: [],
          stocks: [],
          sectors: [],
          sectorWeights: [],
          marketCaps: [],
          marketCapWeights: [],
        };
      }),
    );
  }

  /**
   * Calculate holding quantity and investment as of a specific date
   */
  private calculateHoldingAtDate(
    holding: Holding,
    dateTimestamp: number,
  ): { quantity: number; investment: number } {
    let quantity = 0;
    let investment = 0;

    holding.transactions.forEach((transaction) => {
      if (transaction.date <= dateTimestamp) {
        const isBuy = transaction.type === TransactionType.BUY;
        const multiplier = isBuy ? 1 : -1;

        quantity += multiplier * transaction.quantity;
        investment +=
          multiplier *
          (transaction.quantity * transaction.price +
            (transaction.charges || 0));
      }
    });

    return { quantity, investment };
  }

  private calculatePortfolioWeight(
    holdings: Holding[],
    totalMarketValue: number,
  ): { weight: number[]; stocks: string[] } {
    return holdings
      .filter((h) => (h.marketValue || 0) > 0)
      .sort((a, b) => (b.marketValue || 0) - (a.marketValue || 0))
      .reduce(
        (acc, holding) => {
          const { name, marketValue } = holding;

          acc.weight.push(
            marketValue ? (marketValue / totalMarketValue) * 100 : 0,
          );
          acc.stocks.push(name);

          return acc;
        },
        { weight: [] as number[], stocks: [] as string[] },
      );
  }

  private calculateSectorWeight(
    holdings: Holding[],
    totalMarketValue: number,
  ): { sectors: string[]; weights: number[] } {
    const sectorMap = new Map<string, number>();

    for (const h of holdings) {
      const mv = h.marketValue || 0;
      if (mv <= 0) continue;

      const sector = h.details?.sector?.name || 'Unknown';
      sectorMap.set(sector, (sectorMap.get(sector) || 0) + mv);
    }

    const entries = Array.from(sectorMap.entries()).sort((a, b) => b[1] - a[1]);

    return entries.reduce(
      (acc, [sector, value]) => {
        acc.sectors.push(sector);
        acc.weights.push((value / totalMarketValue) * 100);
        return acc;
      },
      { sectors: [] as string[], weights: [] as number[] },
    );
  }

  private calculateMarketCapWeight(
    holdings: Holding[],
    totalMarketValue: number,
  ): { marketCaps: string[]; weights: number[] } {
    const capMap = new Map<string, number>();

    for (const h of holdings) {
      const mv = h.marketValue || 0;
      if (mv <= 0) continue;

      const capType = h.details?.marketCapType || 'Not Classified';
      capMap.set(capType, (capMap.get(capType) || 0) + mv);
    }

    const entries = Array.from(capMap.entries()).sort((a, b) => b[1] - a[1]);

    return entries.reduce(
      (acc, [capType, value]) => {
        acc.marketCaps.push(capType);
        acc.weights.push((value / totalMarketValue) * 100);
        return acc;
      },
      { marketCaps: [] as string[], weights: [] as number[] },
    );
  }
}
