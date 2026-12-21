import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { LOGGER } from '@nidhi/shared-logger';
import {
  BehaviorSubject,
  Observable,
  catchError,
  distinctUntilKeyChanged,
  forkJoin,
  iif,
  map,
  merge,
  of,
  shareReplay,
  skip,
  switchMap,
  timer,
} from 'rxjs';

import {
  CompanyDetails,
  ExchangeCode,
  ExchangeCodeToNameMap,
  ExchangeNameToCodeMap,
  History,
  IndexConstituents,
  IndexDetails,
  IndexQuotes,
  IntraDay,
  IntraDayStatus,
  PeriodFrequencyQueryParamMap,
  PeriodMap,
  PeriodQueryParam,
  SCREENER_QUOTES_ID,
  SCREENER_QUOTES_VIEW_ID,
  ScreenerFieldMappingResponse,
  ScreenerPreviewResponse,
  SearchResult,
  SearchResultSecondary,
  StockPeerChart,
  VendorStatus,
} from '../../adapters/market.adapter';
import { Constants } from '../../constants';
import {
  ChartCategory,
  ChartData,
  PeerChartData,
  Period,
} from '../../models/chart';
import { Index } from '../../models/index';
import { FinancialType } from '../../models/ipo';
import {
  Direction,
  ExchangeName,
  INDICES,
  MarketStatus,
  Status,
} from '../../models/market';
import { Quote, Stock } from '../../models/stock';
import {
  EtBonusRow,
  EtCorporateActions,
  EtCorporatePage,
  EtDividendRow,
  EtRightsRow,
  EtSplitRow,
} from '../../models/vendor/et-corporate';
import {
  BsResponse,
  CfResponse,
  DraftIpoResponse,
  IpoCalendarResponse,
  IpoDetailsResponse,
  IpoLinksResponse,
  ListedIposOverviewResponse,
  ListingSoonIpoResponse,
  OpenIpoOverviewResponse,
  PnlResponse,
  QuarterlyResponse,
  UpcomingIpoOverviewResponse,
} from '../../models/vendor/etm';
import { ChartUtils } from '../../utils/chart.utils';
import { MarketUtils } from '../../utils/market.utils';
import { SettingsService } from './settings.service';

@Injectable({
  providedIn: 'root',
})
export class MarketService {
  private readonly http = inject(HttpClient);
  private readonly settingsService = inject(SettingsService);
  private readonly logger = inject(LOGGER);

  public marketStatus$: Observable<MarketStatus>;

  private readonly MAX_CHART_HISTORY_IN_DAYS = 5 * 365; // 5 years

  private poll$: Observable<unknown>;
  private refresh$ = new BehaviorSubject(null);

  constructor() {
    this.marketStatus$ = this.settingsService.settings$
      .pipe(
        distinctUntilKeyChanged('refreshInterval'),
        switchMap(({ refreshInterval }) =>
          merge(timer(0, refreshInterval), this.refresh$.pipe(skip(1))),
        ),
      )
      .pipe(
        switchMap(() =>
          this.http.get<IndexQuotes>(Constants.api.INDEX_BY_IDS).pipe(
            map(({ marketStatusDto }): MarketStatus => ({
              lastUpdated: marketStatusDto?.currentTime ?? '',
              status:
                marketStatusDto?.currentMarketStatus === VendorStatus.LIVE
                  ? Status.OPEN
                  : Status.CLOSED,
              startTime: MarketUtils.dateStringToEpoch(
                marketStatusDto?.tradingStartTime ?? '',
              ),
              endTime: MarketUtils.dateStringToEpoch(
                marketStatusDto?.tradingEndTime ?? '',
              ),
            })),
          ),
        ),
      )
      .pipe(shareReplay(1));

    this.poll$ = this.marketStatus$.pipe(
      distinctUntilKeyChanged('status'),
      switchMap(({ status }) =>
        iif(
          () => status === Status.OPEN,
          this.settingsService.settings$.pipe(
            distinctUntilKeyChanged('refreshInterval'),
            switchMap(({ refreshInterval }) =>
              merge(timer(0, refreshInterval), this.refresh$.pipe(skip(1))),
            ),
          ),
          this.refresh$,
        ),
      ),
    );
  }

  public refresh(): void {
    this.refresh$.next(null);
  }

  public getStock(code: string): Observable<Stock | null> {
    if (!code) {
      this.logger.error('getStock called without a stock code!');

      return of(null);
    }

    return this.poll$.pipe(
      switchMap(() =>
        this.http.get<CompanyDetails>(Constants.api.STOCK_QUOTE + code).pipe(
          map((companyDetails): Stock => ({
            name: companyDetails.companyName,
            scripCode: {
              nse: companyDetails.nseScripCode
                ? companyDetails.nseScripCode.toUpperCase().endsWith('EQ')
                  ? companyDetails.nseScripCode.slice(0, -2)
                  : companyDetails.nseScripCode
                : undefined,
              bse: companyDetails.bseScripCode || undefined,
              isin: companyDetails.isinCode || undefined,
            },
            vendorCode: {
              etm: {
                primary: companyDetails.companyId,
                chart:
                  (companyDetails.nseScripCode && companyDetails.nse
                    ? companyDetails.nse.symbol
                    : companyDetails.bse?.symbol) || undefined,
              },
            },
            details: {
              sector: {
                id: String(companyDetails.sectorId),
                name: companyDetails.sectorName,
              },
              industry: {
                id: companyDetails.industryId,
                name: companyDetails.industryName,
              },
              marketCapType:
                companyDetails.nse?.marketCapType ||
                companyDetails.bse?.marketCapType ||
                '',
            },
            quote: {
              nse: companyDetails.nse
                ? {
                    lastUpdated: companyDetails.nse.updatedDate,
                    price: companyDetails.nse.current,
                    change: {
                      direction: MarketUtils.getDirection(
                        companyDetails.nse.percentChange,
                      ),
                      percentage: companyDetails.nse.percentChange,
                      value: companyDetails.nse.absoluteChange,
                    },
                    open: companyDetails.nse.open,
                    close: companyDetails.nse.previousClose,
                    low: companyDetails.nse.low,
                    high: companyDetails.nse.high,
                    fiftyTwoWeekLow: companyDetails.nse.fiftyTwoWeekLowPrice,
                    fiftyTwoWeekHigh: companyDetails.nse.fiftyTwoWeekHighPrice,
                    volume: companyDetails.nse.volume,
                  }
                : undefined,
              bse: companyDetails.bse
                ? {
                    lastUpdated: companyDetails.bse.updatedDate,
                    price: companyDetails.bse.current,
                    change: {
                      direction: MarketUtils.getDirection(
                        companyDetails.bse.percentChange,
                      ),
                      percentage: companyDetails.bse.percentChange,
                      value: companyDetails.bse.absoluteChange,
                    },
                    open: companyDetails.bse.open,
                    close: companyDetails.bse.previousClose,
                    low: companyDetails.bse.low,
                    high: companyDetails.bse.high,
                    fiftyTwoWeekLow: companyDetails.bse.fiftyTwoWeekLowPrice,
                    fiftyTwoWeekHigh: companyDetails.bse.fiftyTwoWeekHighPrice,
                    volume: companyDetails.bse.volume,
                  }
                : undefined,
            },
            metrics: {
              nse: companyDetails.nse
                ? {
                    marketCap: companyDetails.nse.marketCap,
                    faceValue: companyDetails.nse.faceValue,
                    pe: companyDetails.nse.pe,
                    pb: companyDetails.nse.pb,
                    eps: companyDetails.nse.eps,
                    vwap: companyDetails.nse.vwap,
                    dividendYield: companyDetails.nse.dividendYield,
                    bookValue: companyDetails.nse.bookValue,
                  }
                : undefined,
              bse: companyDetails.bse
                ? {
                    marketCap: companyDetails.bse.marketCap,
                    faceValue: companyDetails.bse.faceValue,
                    pe: companyDetails.bse.pe,
                    pb: companyDetails.bse.pb,
                    eps: companyDetails.bse.eps,
                    vwap: companyDetails.bse.vwap,
                    dividendYield: companyDetails.bse.dividendYield,
                    bookValue: companyDetails.bse.bookValue,
                  }
                : undefined,
            },
            performance: {
              nse: companyDetails.nse
                ? {
                    weekly: {
                      direction: MarketUtils.getDirection(
                        companyDetails.nse.performanceW1,
                      ),
                      percentage: companyDetails.nse.performanceW1,
                      value: companyDetails.nse.performanceValueW1,
                    },
                    monthly: {
                      direction: MarketUtils.getDirection(
                        companyDetails.nse.performanceM1,
                      ),
                      percentage: companyDetails.nse.performanceM1,
                      value: companyDetails.nse.performanceValueM1,
                    },
                    quarterly: {
                      direction: MarketUtils.getDirection(
                        companyDetails.nse.performanceM3,
                      ),
                      percentage: companyDetails.nse.performanceM3,
                      value: companyDetails.nse.performanceValueM3,
                    },
                    halfYearly: {
                      direction: MarketUtils.getDirection(
                        companyDetails.nse.performanceM6,
                      ),
                      percentage: companyDetails.nse.performanceM6,
                      value: companyDetails.nse.performanceValueM6,
                    },
                    yearly: {
                      one: {
                        direction: MarketUtils.getDirection(
                          companyDetails.nse.performanceY1,
                        ),
                        percentage: companyDetails.nse.performanceY1,
                        value: companyDetails.nse.performanceValueY1,
                      },
                      three: {
                        direction: MarketUtils.getDirection(
                          companyDetails.nse.performanceY3,
                        ),
                        percentage: companyDetails.nse.performanceY3,
                        value: companyDetails.nse.performanceValueY3,
                      },
                      five: {
                        direction: MarketUtils.getDirection(
                          companyDetails.nse.performanceY5,
                        ),
                        percentage: companyDetails.nse.performanceY5,
                        value: companyDetails.nse.performanceValueY5,
                      },
                    },
                  }
                : undefined,
              bse: companyDetails.bse
                ? {
                    weekly: {
                      direction: MarketUtils.getDirection(
                        companyDetails.bse.performanceW1,
                      ),
                      percentage: companyDetails.bse.performanceW1,
                      value: companyDetails.bse.performanceValueW1,
                    },
                    monthly: {
                      direction: MarketUtils.getDirection(
                        companyDetails.bse.performanceM1,
                      ),
                      percentage: companyDetails.bse.performanceM1,
                      value: companyDetails.bse.performanceValueM1,
                    },
                    quarterly: {
                      direction: MarketUtils.getDirection(
                        companyDetails.bse.performanceM3,
                      ),
                      percentage: companyDetails.bse.performanceM3,
                      value: companyDetails.bse.performanceValueM3,
                    },
                    halfYearly: {
                      direction: MarketUtils.getDirection(
                        companyDetails.bse.performanceM6,
                      ),
                      percentage: companyDetails.bse.performanceM6,
                      value: companyDetails.bse.performanceValueM6,
                    },
                    yearly: {
                      one: {
                        direction: MarketUtils.getDirection(
                          companyDetails.bse.performanceY1,
                        ),
                        percentage: companyDetails.bse.performanceY1,
                        value: companyDetails.bse.performanceValueY1,
                      },
                      three: {
                        direction: MarketUtils.getDirection(
                          companyDetails.bse.performanceY3,
                        ),
                        percentage: companyDetails.bse.performanceY3,
                        value: companyDetails.bse.performanceValueY3,
                      },
                      five: {
                        direction: MarketUtils.getDirection(
                          companyDetails.bse.performanceY5,
                        ),
                        percentage: companyDetails.bse.performanceY5,
                        value: companyDetails.bse.performanceValueY5,
                      },
                    },
                  }
                : undefined,
            },
          })),
        ),
      ),
    );
  }

  public getIndex(
    code: string,
    exchange: ExchangeName,
    complete?: boolean,
  ): Observable<Index | null> {
    return complete
      ? this.getIndexDetails(code, exchange)
      : this.getIndices([code]).pipe(
          map((indices) => (indices.length > 0 ? indices[0] : null)),
        );
  }

  public getStocks(codes: string[]): Observable<Stock[]> {
    const validCodes = codes.filter(Boolean);

    if (validCodes.length === 0) {
      this.logger.error('getStocks called without any stock codes!');

      return of([]);
    }

    return this.poll$.pipe(switchMap(() => this.getScreenerStocks(validCodes)));
  }

  public getIndices(codes: string[]): Observable<Index[]> {
    return this.poll$.pipe(
      switchMap(() =>
        this.http
          .get<IndexQuotes>(
            `${Constants.api.INDEX_BY_IDS}?indexids=${codes.join(',')}`,
          )
          .pipe(
            map((response): Index[] => {
              const indices = response?.indicesList || [];

              return indices.map((index) => ({
                id: index.indexId,
                name: index.indexName,
                exchange:
                  index.exchange?.toLowerCase() === ExchangeName.BSE
                    ? ExchangeName.BSE
                    : ExchangeName.NSE,
                vendorCode: {
                  etm: {
                    primary: index.indexId,
                  },
                },
                quote: {
                  lastUpdated: index.dateTimeLong ?? 0,
                  value: index.lastTradedPrice,
                  change: {
                    direction: MarketUtils.getDirection(index.percentChange),
                    percentage: index.percentChange,
                    value: index.netChange,
                  },
                  fiftyTwoWeekLow: index.fiftyTwoWeekLow,
                  fiftyTwoWeekHigh: index.fiftyTwoWeekHigh,
                  advance: {
                    percentage: index.advancesPerChange,
                    value: index.advances,
                  },
                  decline: {
                    percentage: index.declinesPerChange,
                    value: index.declines,
                  },
                },
                performance: {
                  weekly: {
                    direction: MarketUtils.getDirection(index.r1Week),
                    percentage: index.r1Week,
                    value: index.change1Week,
                  },
                  monthly: {
                    direction: MarketUtils.getDirection(index.r1Month),
                    percentage: index.r1Month,
                    value: index.change1Month,
                  },
                  quarterly: {
                    direction: MarketUtils.getDirection(index.r3Month),
                    percentage: index.r3Month,
                    value: index.change3Month,
                  },
                  halfYearly: {
                    direction: MarketUtils.getDirection(index.r6Month),
                    percentage: index.r6Month,
                    value: index.change6Month,
                  },
                  yearly: {
                    one: {
                      direction: MarketUtils.getDirection(index.r1Year),
                      percentage: index.r1Year,
                      value: index.change1Year,
                    },
                    three: {
                      direction: MarketUtils.getDirection(index.r3Year),
                      percentage: index.r3Year,
                      value: index.change3Year,
                    },
                    five: {
                      direction: MarketUtils.getDirection(index.r5Year),
                      percentage: index.r5Year,
                      value: index.change5Year,
                    },
                  },
                },
              }));
            }),
            catchError((error: unknown) => {
              this.logger.error(
                `Failed to fetch indices: ${error instanceof Error ? error.message : 'unknown error'}`,
              );

              return of([]);
            }),
          ),
      ),
    );
  }

  public getMainIndices(): Observable<Index[]> {
    const indexSymbols = [];
    const niftyFifty = INDICES.nse.find((index) => index.main === true);
    const sensex = INDICES.bse.find((index) => index.main === true);

    if (niftyFifty) {
      indexSymbols.push(niftyFifty.etm.id);
    }

    if (sensex) {
      indexSymbols.push(sensex.etm.id);
    }

    return this.getIndices(indexSymbols);
  }

  public getHistoricalChart(
    symbol: string,
    category: ChartCategory,
  ): Observable<ChartData[]> {
    const vendorSymbol =
      category === ChartCategory.STOCK
        ? symbol
        : [...INDICES.nse, ...INDICES.bse].find(
            (index) => index.etm.id === symbol,
          )?.etm.symbol || '';

    if (vendorSymbol) {
      const url =
        category === ChartCategory.STOCK
          ? Constants.api.STOCK_HISTORIC_CHART
          : Constants.api.INDEX_HISTORIC_CHART;
      const from = ChartUtils.getTimestampSince(
        new Date(),
        this.MAX_CHART_HISTORY_IN_DAYS,
      );
      const to = Date.now();
      const queryParams = `symbol=${encodeURIComponent(vendorSymbol)}&from=${ChartUtils.epochToUtcTimestamp(from)}&to=${ChartUtils.epochToUtcTimestamp(to)}`;

      return from > 0
        ? this.http.get<History>(url + queryParams).pipe(
            map(({ noData, dates, o, c, h, l, v }): ChartData[] => {
              if (noData) {
                return [];
              }

              // The API appends a duplicate point for the current day;
              // keep the last occurrence per date so indices stay aligned.
              const indexByDate = new Map<string, number>();

              (dates ?? []).forEach((date, i) => {
                const time = new Date(date).toLocaleDateString('en-CA', {
                  timeZone: 'Asia/Kolkata',
                });
                indexByDate.set(time, i);
              });

              return [...indexByDate.entries()].map(
                ([time, i], dedupIndex, entries) => {
                  const previousIndex =
                    dedupIndex > 0 ? entries[dedupIndex - 1][1] : undefined;
                  const previousDayClose =
                    previousIndex !== undefined ? c[previousIndex] : undefined;
                  const todayClose = c[i];

                  let changeValue, changePercent;

                  if (previousDayClose) {
                    changeValue = todayClose - previousDayClose;
                    changePercent = (changeValue / previousDayClose) * 100;
                  }

                  return {
                    time,
                    open: o[i],
                    close: c[i],
                    high: h[i],
                    low: l[i],
                    value: c[i],
                    volume: v[i],
                    previousDayClose,
                    change:
                      changeValue !== undefined && changePercent !== undefined
                        ? {
                            direction: MarketUtils.getDirection(changePercent),
                            percentage: changePercent,
                            value: changeValue,
                          }
                        : undefined,
                    lineColor:
                      changePercent &&
                      MarketUtils.getDirection(changePercent) === Direction.UP
                        ? '#22c55e'
                        : '#ef4444',
                  };
                },
              ) as ChartData[];
            }),
          )
        : of([]);
    } else {
      this.logger.error(`Stock / Index not found for symbol: ${symbol}`);

      return of([]);
    }
  }

  // TODO: Get full data on initial request and partial data thereafter
  public getIntraDayChart(
    symbol: string,
    category: ChartCategory,
  ): Observable<ChartData[]> {
    const vendorSymbol =
      category === ChartCategory.STOCK
        ? symbol
        : [...INDICES.nse, ...INDICES.bse].find(
            (index) => index.etm.id === symbol,
          )?.mc?.symbol || '';

    if (symbol) {
      const url =
        category === ChartCategory.STOCK
          ? Constants.api.STOCK_INTRA_DAY_CHART
          : Constants.api.INDEX_INTRA_DAY_CHART;
      const day = MarketUtils.getLastBusinessDay(new Date());
      const from = day.setHours(9, 15, 0, 0); // 9:15 AM IST
      const to = day.setHours(15, 30, 0, 0); // 3:30 PM IST
      const queryParams = `${encodeURIComponent(vendorSymbol)}&from=${ChartUtils.epochToUtcTimestamp(from)}&to=${ChartUtils.epochToUtcTimestamp(to)}`;

      return from > 0
        ? this.poll$.pipe(
            switchMap(() =>
              this.http.get<IntraDay>(url + queryParams).pipe(
                map(({ s, data }): ChartData[] => {
                  return s === IntraDayStatus.OK && data && data.length > 0
                    ? (data as ChartData[])
                    : [];
                }),
              ),
            ),
          )
        : of([]);
    } else {
      this.logger.error(`Stock / Index not found for symbol: ${symbol}`);

      return of([]);
    }
  }

  public search(query: string): Observable<Stock[]> {
    return query
      ? this.http.get<SearchResult[]>(Constants.api.STOCK_SEARCH + query).pipe(
          map((results) =>
            results
              .filter((result) => result.entityType === 'company')
              .map((stock): Stock => ({
                name: stock.tagName,
                vendorCode: {
                  etm: {
                    primary: stock.tagId,
                    chart: stock.symbol,
                  },
                },
                scripCode: {},
                quote: {
                  nse: {
                    price: MarketUtils.stringToNumber(stock.lastTradedPrice),
                    change: {
                      direction: MarketUtils.getDirection(
                        MarketUtils.stringToNumber(stock.percentChange),
                      ),
                      percentage: MarketUtils.stringToNumber(
                        stock.percentChange,
                      ),
                      value: MarketUtils.stringToNumber(stock.NetChange),
                    },
                  },
                },
              })),
          ),
        )
      : of([]);
  }

  public searchSecondary(query: string): Observable<Stock[]> {
    return query
      ? this.http
          .get<SearchResultSecondary>(
            Constants.api.STOCK_SEARCH_SECONDARY + query,
          )
          .pipe(
            map(
              ({ result }): Stock[] =>
                result?.map((searchResult): Stock => ({
                  name: searchResult.fullnm || searchResult.name,
                  vendorCode: {
                    etm: {
                      primary: '',
                    },
                    mc: {
                      primary: searchResult.id,
                    },
                  },
                  scripCode: {
                    isin: searchResult.isinid || undefined,
                    nse: searchResult.nseid || undefined,
                    bse:
                      parseInt(searchResult.bseid) !== 0
                        ? searchResult.bseid
                        : undefined,
                  },
                })) ?? [],
            ),
          )
      : of([]);
  }

  public getHistoricPeerChart(
    symbols: string[],
    period: Period,
  ): Observable<PeerChartData[]> {
    if (period === Period.ONE_DAY) {
      this.logger.error(`Period not supported: ${period}`);

      return of([]);
    }

    if (symbols?.length > 0) {
      const periodQueryParam = PeriodMap[period] || '';
      const frequency =
        PeriodFrequencyQueryParamMap[periodQueryParam as PeriodQueryParam] ||
        '';
      const queryParams = `scripcode=${encodeURIComponent(symbols.join(','))}&period=${periodQueryParam}&frequency=${frequency}`;

      if (periodQueryParam && frequency) {
        return this.http
          .get<StockPeerChart>(
            Constants.api.STOCK_HISTORIC_PEER_CHART + queryParams,
          )
          .pipe(
            map(({ results }): PeerChartData[] => {
              return results && results.length > 0
                ? results.map(({ companydata, quoteData }): PeerChartData => ({
                    symbol: companydata?.scripcode ?? '',
                    data:
                      quoteData?.map((quoteData): ChartData => ({
                        time: new Date(quoteData.Date).toLocaleDateString(
                          'en-CA',
                          {
                            timeZone: 'Asia/Kolkata',
                          },
                        ),
                        value: quoteData.Close || quoteData.close || 0,
                      })) ?? [],
                  }))
                : [];
            }),
          );
      } else {
        this.logger.error(`Unable to map period with frequency: ${period}`);

        return of([]);
      }
    } else {
      this.logger.error(`Stock symbol list is empty: ${symbols}`);

      return of([]);
    }
  }

  public getIntraDayPeerChart(symbols: string[]): Observable<PeerChartData[]> {
    if (symbols?.length > 0) {
      return this.http
        .get<StockPeerChart>(
          Constants.api.STOCK_INTRA_DAY_PEER_CHART +
            encodeURIComponent(symbols.join(',')),
        )
        .pipe(
          map(({ results }): PeerChartData[] => {
            return results && results.length > 0
              ? results.map(({ companydata, quoteData }): PeerChartData => ({
                  symbol: companydata?.scripcode ?? '',
                  data:
                    quoteData?.map((quoteData): ChartData => ({
                      time: new Date(quoteData.Date).toLocaleDateString(
                        'en-CA',
                        {
                          timeZone: 'Asia/Kolkata',
                        },
                      ),
                      value: quoteData.Close || quoteData.close || 0,
                    })) ?? [],
                }))
              : [];
          }),
        );
    } else {
      this.logger.error(`Stock symbol list is empty: ${symbols}`);

      return of([]);
    }
  }

  public getScreenerFieldMapping(): Observable<ScreenerFieldMappingResponse> {
    return this.http.get<ScreenerFieldMappingResponse>(
      Constants.api.SCREENER_FIELDS,
    );
  }

  public getScreenerPreview(
    queryCondition: string,
    pagesize = 20,
    pageno = 1,
    viewId?: number,
    screenerId?: number,
  ): Observable<ScreenerPreviewResponse> {
    return this.http.post<ScreenerPreviewResponse>(Constants.api.SCREENER, {
      viewId,
      screenerId,
      pagesize,
      pageno,
      queryCondition,
    });
  }

  public getIpoCalendar(calendarKey: string): Observable<IpoCalendarResponse> {
    return this.http.get<IpoCalendarResponse>(
      `${Constants.api.IPO_CALENDAR}${calendarKey}`,
    );
  }

  public getIpoDetails(companyId: string): Observable<IpoDetailsResponse> {
    return this.http.get<IpoDetailsResponse>(
      `${Constants.api.IPO_DETAILS}${companyId}`,
    );
  }

  public getIpoDetailsOnly(companyId: string): Observable<IpoLinksResponse> {
    return this.http.get<IpoLinksResponse>(
      `${Constants.api.IPO_DETAILS_ONLY}${companyId}`,
    );
  }

  public getIpoListedOverview(): Observable<ListedIposOverviewResponse> {
    return this.http.get<ListedIposOverviewResponse>(Constants.api.IPO_LISTED);
  }

  public getIpoOverviewOpen(pageNo = 1): Observable<OpenIpoOverviewResponse> {
    return this.http.get<OpenIpoOverviewResponse>(
      `${Constants.api.IPO_OVERVIEW}?section=open&pageSize=5&pageNo=${pageNo}`,
    );
  }

  public getIpoOverviewUpcoming(): Observable<UpcomingIpoOverviewResponse> {
    return this.http.get<UpcomingIpoOverviewResponse>(
      `${Constants.api.IPO_OVERVIEW}?section=upcoming&pageSize=1000`,
    );
  }

  public getIpoOverviewListing(): Observable<ListingSoonIpoResponse> {
    return this.http.get<ListingSoonIpoResponse>(
      `${Constants.api.IPO_OVERVIEW}?section=listing&pageSize=1000`,
    );
  }

  public getIpoDraftIssues(
    page = 1,
    limit = Constants.configs.defaults.IPO_DRAFT_PAGE_SIZE,
  ): Observable<DraftIpoResponse> {
    return this.http.get<DraftIpoResponse>(
      `${Constants.api.IPO_DRAFT}?page=${page}&limit=${limit}`,
    );
  }

  public getIpoStockQuote(
    companyId: string,
  ): Observable<CompanyDetails | null> {
    return this.http.get<CompanyDetails | null>(
      `${Constants.api.STOCK_QUOTE}${companyId}`,
    );
  }

  public getIpoFinancials(
    companyId: string,
    type = 'standalone',
  ): Observable<{
    pnl: PnlResponse;
    quarterly: QuarterlyResponse;
    bs: BsResponse;
    cf: CfResponse;
  }> {
    const typeParam =
      type && type !== FinancialType.CONSOLIDATED ? `&type=${type}` : '';
    const base = Constants.api.IPO_FINANCIALS;
    const params = `?currencyformat=crores&year=0&noofyears=0&companyid=${companyId}${typeParam}`;

    return forkJoin({
      pnl: this.http.get<PnlResponse>(
        `${base}/GetProfitAndLossStatementInCurrencyFormat.json${params}`,
      ),
      quarterly: this.http.get<QuarterlyResponse>(
        `${base}/GetQuarterlyResultsInCurrencyFormat.json?currencyformat=crores&companyid=${companyId}${typeParam}`,
      ),
      bs: this.http.get<BsResponse>(
        `${base}/GetBalanceSheetInCurrencyFormat.json${params}`,
      ),
      cf: this.http.get<CfResponse>(
        `${base}/GetCompanyCashFlowInCurrencyFormat.json?currencyformat=crores&noofyears=0&companyid=${companyId}${typeParam}`,
      ),
    });
  }

  /**
   * Corporate actions (last 1y + upcoming) for many companies in
   * one batched POST per event type. A failing endpoint yields []
   * for that type instead of failing the whole sync.
   */
  public getCorporateActions(
    companyIds: string[],
  ): Observable<EtCorporateActions> {
    const empty: EtCorporateActions = {
      dividend: [],
      bonus: [],
      split: [],
      rights: [],
    };

    if (!companyIds.length) {
      return of(empty);
    }

    const fetchAll = <T>(url: string): Observable<T[]> => {
      const fetchPage = (pageNo: number, acc: T[]): Observable<T[]> =>
        this.http
          .post<EtCorporatePage<T>>(url, {
            filterValue: companyIds,
            filterType: 'company',
            duration: 'default',
            pageNo,
            marketcap: 'All',
            pageSize: 500,
          })
          .pipe(
            catchError(() =>
              of({
                searchresult: [],
                pagesummary: {
                  totalRecords: 0,
                  totalpages: 0,
                  pagesize: 500,
                  pageno: pageNo,
                },
              } as EtCorporatePage<T>),
            ),
            switchMap(({ searchresult, pagesummary }) => {
              const merged = [...acc, ...(searchresult ?? [])];

              return pageNo < (pagesummary?.totalpages || 0)
                ? fetchPage(pageNo + 1, merged)
                : of(merged);
            }),
          );

      return fetchPage(1, []);
    };

    return forkJoin({
      dividend: fetchAll<EtDividendRow>(Constants.api.CORPORATE_DIVIDEND),
      bonus: fetchAll<EtBonusRow>(Constants.api.CORPORATE_BONUS),
      split: fetchAll<EtSplitRow>(Constants.api.CORPORATE_SPLIT),
      rights: fetchAll<EtRightsRow>(Constants.api.CORPORATE_RIGHTS),
    });
  }

  private getScreenerStocks(codes: string[]): Observable<Stock[]> {
    const queryCondition = `Company ID In(${codes.join(', ')})`;

    return this.getScreenerPreview(
      queryCondition,
      codes.length,
      1,
      SCREENER_QUOTES_VIEW_ID,
      SCREENER_QUOTES_ID,
    ).pipe(
      map((response): Stock[] => {
        const rows = response?.dataList || [];

        return rows.flatMap((row): Stock[] => {
          if (!row.assetId) {
            return [];
          }

          const fields = new Map(
            (row.data || []).map((field) => [field.keyId, field]),
          );
          const numericField = (keyId: string): number | undefined => {
            const field = fields.get(keyId);
            const raw = field?.value ?? field?.filterFormatValue;

            if (raw === undefined || raw === '') {
              return undefined;
            }

            const value = MarketUtils.stringToNumber(raw);

            return Number.isFinite(value) ? value : undefined;
          };
          const price = numericField('lastTradedPrice') ?? 0;
          const close = numericField('closePrice');
          const changeValue = close !== undefined ? price - close : 0;
          const percentage = close ? (changeValue / close) * 100 : 0;
          const symbol = row.assetSymbol || '';

          return [
            {
              name: row.assetName || '',
              scripCode: {
                nse: symbol.toUpperCase().endsWith('EQ')
                  ? symbol.slice(0, -2)
                  : symbol || undefined,
              },
              vendorCode: {
                etm: {
                  primary: row.assetId,
                  chart: symbol || undefined,
                },
              },
              quote: {
                nse: {
                  price,
                  change: {
                    direction: MarketUtils.getDirection(percentage),
                    percentage,
                    value: changeValue,
                  },
                  close,
                  volume: numericField('volume'),
                },
              },
            },
          ];
        });
      }),
      catchError((error: unknown) => {
        this.logger.error(
          `Failed to fetch stocks from screener API: ${error instanceof Error ? error.message : 'unknown error'}`,
        );

        return of([]);
      }),
    );
  }

  private getIndexDetails(
    code: string,
    exchange: ExchangeName,
  ): Observable<Index> {
    return this.poll$.pipe(
      switchMap(() =>
        forkJoin({
          index: this.http
            .get<IndexDetails>(Constants.api.INDEX_QUOTE + code)
            .pipe(
              map((indexDetails): Index => ({
                id: indexDetails.assetId,
                name: indexDetails.assetName,
                exchange:
                  ExchangeCodeToNameMap[
                    indexDetails.assetExchangeId as ExchangeCode
                  ],
                vendorCode: {
                  etm: {
                    primary: indexDetails.assetId,
                  },
                },
                quote: {
                  lastUpdated: indexDetails.dateTime,
                  value: indexDetails.lastTradedPrice,
                  change: {
                    direction: MarketUtils.getDirection(
                      indexDetails.percentChange,
                    ),
                    percentage: indexDetails.percentChange,
                    value: indexDetails.netChange,
                  },
                  open: indexDetails.keyMetrics?.openPrice ?? 0,
                  close: indexDetails.keyMetrics?.previousClose ?? 0,
                  low: indexDetails.keyMetrics?.lowPrice ?? 0,
                  high: indexDetails.keyMetrics?.highPrice ?? 0,
                  fiftyTwoWeekLow: indexDetails.fiftyTwoWeekLow,
                  fiftyTwoWeekHigh: indexDetails.fiftyTwoWeekHigh,
                  advance: {
                    percentage: indexDetails.advancesPercentage,
                    value: indexDetails.advances,
                  },
                  decline: {
                    percentage: indexDetails.declinesPercentage,
                    value: indexDetails.declines,
                  },
                },
                metrics: {
                  marketCap: indexDetails.keyMetrics?.marketCap ?? 0,
                  pe: indexDetails.keyMetrics?.peRatio ?? 0,
                  pb: indexDetails.keyMetrics?.pbRatio ?? 0,
                  dividendYield: indexDetails.keyMetrics?.dividendYield ?? 0,
                },
                performance: {
                  weekly: {
                    direction: MarketUtils.getDirection(indexDetails.r1Week),
                    percentage: indexDetails.r1Week,
                    value: indexDetails.change1Week,
                  },
                  monthly: {
                    direction: MarketUtils.getDirection(indexDetails.r1Month),
                    percentage: indexDetails.r1Month,
                    value: indexDetails.change1Month,
                  },
                  quarterly: {
                    direction: MarketUtils.getDirection(indexDetails.r3Month),
                    percentage: indexDetails.r3Month,
                    value: indexDetails.change3Month,
                  },
                  halfYearly: {
                    direction: MarketUtils.getDirection(indexDetails.r6Month),
                    percentage: indexDetails.r6Month,
                    value: indexDetails.change6Month,
                  },
                  yearly: {
                    one: {
                      direction: MarketUtils.getDirection(indexDetails.r1Year),
                      percentage: indexDetails.r1Year,
                      value: indexDetails.change1Year,
                    },
                    three: {
                      direction: MarketUtils.getDirection(indexDetails.r3Year),
                      percentage: indexDetails.r3Year,
                      value: indexDetails.change3Year,
                    },
                    five: {
                      direction: MarketUtils.getDirection(indexDetails.r5Year),
                      percentage: indexDetails.r5Year,
                      value: indexDetails.change5Year,
                    },
                  },
                },
              })),
            ),
          constituents: this.http
            .get<IndexConstituents>(
              Constants.api.INDEX_CONSTITUENTS +
                `exchange=${ExchangeNameToCodeMap[exchange] || ''}&indexid=${code}&sortby=netChange`,
            )
            .pipe(
              map(({ searchresult }): Stock[] => {
                const companies = searchresult?.[0]?.companies;

                return companies && companies.length > 0
                  ? companies.map((company): Stock => {
                      const quote: Quote = {
                        price: company.current,
                        change: {
                          direction: MarketUtils.getDirection(
                            company.percentChange,
                          ),
                          percentage: company.percentChange,
                          value: company.change,
                        },
                        volume: company.volumeInLacs * 100000,
                      };

                      const stock: Stock = {
                        name: company.companyName,
                        vendorCode: {
                          etm: {
                            primary: company.companyId,
                            chart: company.symbol,
                          },
                        },
                        scripCode: {
                          nse:
                            exchange === ExchangeName.NSE &&
                            company.nseScripCode
                              ? company.nseScripCode
                              : undefined,
                          bse:
                            exchange === ExchangeName.BSE &&
                            company.bseScripCode
                              ? company.bseScripCode
                              : undefined,
                        },
                        quote: {
                          nse:
                            exchange === ExchangeName.NSE ? quote : undefined,
                          bse:
                            exchange === ExchangeName.BSE ? quote : undefined,
                        },
                      };

                      return stock;
                    })
                  : [];
              }),
            ),
        }).pipe(
          map(({ index, constituents }) => ({
            ...index,
            constituents,
          })),
        ),
      ),
    );
  }
}
