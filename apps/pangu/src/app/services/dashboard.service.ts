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
  CompositionEntry,
  PeerChartData,
  Period,
  PortfolioPerformanceChartData,
} from '../models/chart';
import { Index } from '../models/index';
import { Kpi, KpiCard } from '../models/kpi';
import { Direction, INDICES } from '../models/market';
import { Holding, Portfolio, TransactionType } from '../models/portfolio';
import { MarketUtils } from '../utils/market.utils';
import {
  calculateHoldingStateAtDate,
  eventCashInRange,
} from '../utils/transaction.utils';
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
      switchMap(([indices, portfolio]: [Index[], Portfolio]) =>
        this.fetchTwrr$(portfolio.holdings).pipe(
          map(({ portfolioTwrr }) => ({
            cards: [
              ...(portfolio.holdings.length > 0
                ? [
                    {
                      id: 'portfolio',
                      title: `Portfolio (${portfolio.holdings.filter((h) => (h.quantity || 0) > 0).length})`,
                      routeLink: Constants.routes.PORTFOLIO,
                      value: portfolio.marketValue,
                      investment: portfolio.investment,
                      sections: [
                        {
                          label: 'Day',
                          value: portfolio.marketValue,
                          change: portfolio.dayProfitLoss,
                          advance: portfolio.dayAdvance,
                          decline: portfolio.dayDecline,
                        },
                        {
                          label: 'Total',
                          value: portfolio.marketValue,
                          change: portfolio.totalProfitLoss,
                          advance: portfolio.totalAdvance,
                          decline: portfolio.totalDecline,
                        },
                        ...(portfolio.xirr !== undefined
                          ? [
                              {
                                label: 'XIRR',
                                value: portfolio.marketValue,
                                change: {
                                  direction:
                                    portfolio.xirr >= 0
                                      ? Direction.UP
                                      : Direction.DOWN,
                                  percentage: portfolio.xirr * 100,
                                  value: portfolio.totalProfitLoss.value,
                                },
                                advance: portfolio.totalAdvance,
                                decline: portfolio.totalDecline,
                              },
                            ]
                          : []),
                        ...(portfolioTwrr !== undefined
                          ? [
                              {
                                label: 'TWRR (5Y)',
                                value: portfolio.marketValue,
                                change: {
                                  direction:
                                    portfolioTwrr >= 0
                                      ? Direction.UP
                                      : Direction.DOWN,
                                  percentage: portfolioTwrr * 100,
                                  value: portfolio.totalProfitLoss.value,
                                },
                                advance: portfolio.totalAdvance,
                                decline: portfolio.totalDecline,
                              },
                            ]
                          : []),
                      ],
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
                exchange: index.exchange,
                routeLink: `${Constants.routes.INDICES}/${index.exchange}/${index.id}`,
              })),
            ],
          })),
        ),
      ),
    );
  }

  /**
   * Per-holding trailing TWRR (fraction) keyed by ETM company id,
   * computed from one 5Y peer-chart fetch for all held symbols.
   */
  public getHoldingTwrrs$(): Observable<Map<string, number>> {
    return this.portfolioService.portfolio$.pipe(
      switchMap((portfolio) =>
        this.fetchTwrr$(portfolio.holdings).pipe(
          map(({ bySymbol }) => bySymbol),
        ),
      ),
      shareReplay(1),
    );
  }

  /** Portfolio-level trailing TWRR (fraction, 5Y window). */
  public getPortfolioTwrr$(): Observable<number | undefined> {
    return this.portfolioService.portfolio$.pipe(
      switchMap((portfolio) =>
        this.fetchTwrr$(portfolio.holdings).pipe(
          map(({ portfolioTwrr }) => portfolioTwrr),
        ),
      ),
      shareReplay(1),
    );
  }

  private fetchTwrr$(holdings: Holding[]): Observable<{
    portfolioTwrr?: number;
    bySymbol: Map<string, number>;
  }> {
    const empty = {
      portfolioTwrr: undefined,
      bySymbol: new Map<string, number>(),
    };
    const symbols = [
      ...new Set(
        holdings
          .filter((h) => (h.transactions?.length ?? 0) > 0)
          .map((h) => h.vendorCode?.etm?.chart)
          .filter(Boolean) as string[],
      ),
    ];

    if (!symbols.length) return of(empty);

    return this.marketService
      .getHistoricPeerChart(symbols, Period.FIVE_YEAR)
      .pipe(
        map((peerChartData) => {
          const bySymbol = new Map<string, number>();

          for (const holding of holdings) {
            const code = holding.vendorCode?.etm?.chart;
            const primary = holding.vendorCode?.etm?.primary;
            if (!code || !primary) continue;
            const peer = peerChartData.find(
              (p) =>
                MarketUtils.normalizeChartSymbol(p.symbol) ===
                MarketUtils.normalizeChartSymbol(code),
            );
            if (!peer) continue;
            const series = this.calculatePortfolioSeries([holding], [peer]);
            const last = series[series.length - 1]?.value;
            if (last !== undefined) bySymbol.set(primary, last / 100);
          }

          const portfolioSeries = this.calculatePortfolioSeries(
            holdings,
            peerChartData,
          );
          const lastPortfolio =
            portfolioSeries[portfolioSeries.length - 1]?.value;

          // Mirror the per-holding display rule (hidden under 30
          // days): a portfolio younger than 30 days has no meaningful
          // trailing return to annualize yet.
          const firstTransactionDate = holdings.reduce<number | undefined>(
            (earliest, holding) => {
              for (const transaction of holding.transactions ?? []) {
                if (
                  Number.isFinite(transaction.date) &&
                  (earliest === undefined || transaction.date < earliest)
                ) {
                  earliest = transaction.date;
                }
              }
              return earliest;
            },
            undefined,
          );

          return {
            portfolioTwrr:
              lastPortfolio !== undefined &&
              firstTransactionDate !== undefined &&
              Date.now() - firstTransactionDate >= 30 * 86400000
                ? lastPortfolio / 100
                : undefined,
            bySymbol,
          };
        }),
        catchError(() => of(empty)),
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
            // A failed peer-chart fetch must not kill the dashboard
            // subscription (blank chart until navigation); emit empty
            // like the benchmark series do.
            catchError(() => of([] as ChartData[])),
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
            catchError(() => of([] as ChartData[])),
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
    let prevDateTimestamp: number | undefined;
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

        // Vendor prices are split/bonus-adjusted (verified, plan
        // D13) so no quantity-factor correction is applied here.
        // Dividend prices are raw (mostly): add cash actually
        // received in this interval for a total-return TWRR.
        const eventCash =
          prevDateTimestamp === undefined
            ? 0
            : holdings.reduce(
                (sum, holding) =>
                  sum +
                  eventCashInRange(
                    holding.transactions,
                    prevDateTimestamp as number,
                    dateTimestamp,
                    [TransactionType.DIVIDEND, TransactionType.RIGHTS_SELL],
                  ),
                0,
              );

        indexValue *= (numerator + eventCash) / prevValue;
        displayValue = indexValue - 100;
      } else {
        // Restart the index when the previous date held no capital
        // (e.g. the first purchase happens inside the window).
        indexValue = 100;
        displayValue = 0;
      }

      prevValue = valueAtDate;
      prevDateTimestamp = dateTimestamp;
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
    stockEntries: CompositionEntry[];
    stockOthers: CompositionEntry[];
    sectors: string[];
    sectorWeights: number[];
    sectorEntries: CompositionEntry[];
    sectorOthers: CompositionEntry[];
    marketCaps: string[];
    marketCapWeights: number[];
    marketCapEntries: CompositionEntry[];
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
            weight: stockWeights.weight,
            stocks: stockWeights.stocks,
            stockEntries: stockWeights.entries,
            stockOthers: stockWeights.others,
            sectors: sectorWeights.sectors,
            sectorWeights: sectorWeights.weights,
            sectorEntries: sectorWeights.entries,
            sectorOthers: sectorWeights.others,
            marketCaps: marketCapWeights.marketCaps,
            marketCapWeights: marketCapWeights.weights,
            marketCapEntries: marketCapWeights.entries,
          };
        }
        return {
          weight: [],
          stocks: [],
          stockEntries: [],
          stockOthers: [],
          sectors: [],
          sectorWeights: [],
          sectorEntries: [],
          sectorOthers: [],
          marketCapEntries: [],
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
    return calculateHoldingStateAtDate(holding.transactions, dateTimestamp);
  }

  private topWithOthers(
    entries: CompositionEntry[],
    limit = 5,
  ): { entries: CompositionEntry[]; others: CompositionEntry[] } {
    if (entries.length <= limit) {
      return { entries, others: [] };
    }

    const rest = entries.slice(limit);
    const othersEntry: CompositionEntry = {
      label: 'Others',
      value: rest.reduce((sum, e) => sum + e.value, 0),
      valueInr: rest.reduce((sum, e) => sum + e.valueInr, 0),
      secondary: `${rest.reduce((sum, e) => sum + e.count, 0)} stocks`,
      count: rest.reduce((sum, e) => sum + e.count, 0),
    };

    return { entries: [...entries.slice(0, limit), othersEntry], others: rest };
  }

  private calculatePortfolioWeight(
    holdings: Holding[],
    totalMarketValue: number,
  ): {
    weight: number[];
    stocks: string[];
    entries: CompositionEntry[];
    others: CompositionEntry[];
  } {
    const all = holdings
      .filter((h) => (h.marketValue || 0) > 0)
      .sort((a, b) => (b.marketValue || 0) - (a.marketValue || 0))
      .map((holding) => ({
        label: holding.name,
        value: holding.marketValue
          ? (holding.marketValue / totalMarketValue) * 100
          : 0,
        valueInr: holding.marketValue || 0,
        secondary: '',
        count: 1,
      }));
    const top = this.topWithOthers(all);

    return {
      weight: top.entries.map((e) => e.value),
      stocks: top.entries.map((e) => e.label),
      entries: top.entries,
      others: top.others,
    };
  }

  private calculateSectorWeight(
    holdings: Holding[],
    totalMarketValue: number,
  ): {
    sectors: string[];
    weights: number[];
    entries: CompositionEntry[];
    others: CompositionEntry[];
  } {
    const sectorMap = new Map<string, { valueInr: number; count: number }>();

    for (const h of holdings) {
      const mv = h.marketValue || 0;
      if (mv <= 0) continue;

      const sector = h.details?.sector?.name || 'Unknown';
      const existing = sectorMap.get(sector) ?? { valueInr: 0, count: 0 };
      existing.valueInr += mv;
      existing.count += 1;
      sectorMap.set(sector, existing);
    }

    const all = Array.from(sectorMap.entries())
      .sort((a, b) => b[1].valueInr - a[1].valueInr)
      .map(([label, agg]) => ({
        label,
        value: (agg.valueInr / totalMarketValue) * 100,
        valueInr: agg.valueInr,
        secondary: `${agg.count} stocks`,
        count: agg.count,
      }));
    const top = this.topWithOthers(all);

    return {
      sectors: top.entries.map((e) => e.label),
      weights: top.entries.map((e) => e.value),
      entries: top.entries,
      others: top.others,
    };
  }

  private calculateMarketCapWeight(
    holdings: Holding[],
    totalMarketValue: number,
  ): {
    marketCaps: string[];
    weights: number[];
    entries: CompositionEntry[];
  } {
    const capMap = new Map<string, { valueInr: number; count: number }>();

    for (const h of holdings) {
      const mv = h.marketValue || 0;
      if (mv <= 0) continue;

      const capType = h.details?.marketCapType || 'Not Classified';
      const existing = capMap.get(capType) ?? { valueInr: 0, count: 0 };
      existing.valueInr += mv;
      existing.count += 1;
      capMap.set(capType, existing);
    }

    const entries = Array.from(capMap.entries())
      .sort((a, b) => b[1].valueInr - a[1].valueInr)
      .map(([label, agg]) => ({
        label,
        value: (agg.valueInr / totalMarketValue) * 100,
        valueInr: agg.valueInr,
        secondary: `${agg.count} stocks`,
        count: agg.count,
      }));

    return {
      marketCaps: entries.map((e) => e.label),
      weights: entries.map((e) => e.value),
      entries,
    };
  }
}
