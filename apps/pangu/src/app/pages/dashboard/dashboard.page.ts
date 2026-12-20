import { CommonModule, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DOCUMENT,
  ElementRef,
  HostListener,
  inject,
  OnDestroy,
  signal,
  viewChild,
} from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { UntilDestroy, untilDestroyed } from '@ngneat/until-destroy';
import { LOGGER } from '@nidhi/shared-logger';
import {
  ChartConfiguration,
  ChartData as DoughnutChartData,
  Plugin,
} from 'chart.js';
import {
  AreaSeries,
  createChart,
  IChartApi,
  ISeriesApi,
  LineSeries,
  LineStyle,
  LineType,
  MouseEventParams,
} from 'lightweight-charts';
import { BaseChartDirective } from 'ng2-charts';
import {
  combineLatest,
  delay,
  distinctUntilChanged,
  distinctUntilKeyChanged,
  Observable,
  switchMap,
  tap,
} from 'rxjs';

import { MetricInfoSheetComponent } from '../../components/metric-info-sheet/metric-info-sheet.component';
import {
  ChartData,
  ChartType,
  CompositionEntry,
  Period,
  PortfolioPerformanceChartData,
} from '../../models/chart';
import { Kpi, KpiCard, KpiCardSection } from '../../models/kpi';
import { Direction } from '../../models/market';
import { ColorScheme } from '../../models/settings';
import { ValueOrPlaceholderPipe } from '../../pipes/value-or-placeholder.pipe';
import { SettingsService } from '../../services/core/settings.service';
import { DashboardService } from '../../services/dashboard.service';
import { ChartUtils } from '../../utils/chart.utils';
import { MarketUtils } from '../../utils/market.utils';

type CompositionTab = 'stocks' | 'sectors' | 'marketCap';

interface CompositionDataset {
  labels: string[];
  data: number[];
  backgroundColor: string[];
}

interface CompositionListEntry extends CompositionEntry {
  color: string;
}

export interface CenterTextOptions {
  entries: CompositionEntry[];
  totalCount: number;
  totalValueInr: number;
  countLabel: string;
  textColor: string;
  subColor: string;
  primaryColor: string;
}

const OTHERS_COLOR = '#9ca3af';

export const centerTextPlugin: Plugin<'doughnut'> = {
  id: 'centerText',
  afterDraw(chart) {
    // Live data is stashed on the chart instance each update: ng2-charts
    // clones options at creation, so the config snapshot goes stale on tab switch.
    const live = (chart as unknown as { $centerText?: CenterTextOptions })
      .$centerText;
    const opts =
      live ??
      (
        chart.config.options?.plugins as
          { centerText?: CenterTextOptions } | undefined
      )?.centerText;
    if (!opts?.entries?.length) return;

    const { ctx, chartArea } = chart;
    if (!chartArea) return;

    const active = chart.getActiveElements()[0];
    const entry = active ? opts.entries[active.index] : undefined;
    const centerX = (chartArea.left + chartArea.right) / 2;
    const centerY = (chartArea.top + chartArea.bottom) / 2;
    const maxLabelWidth =
      Math.min(
        chartArea.right - chartArea.left,
        chartArea.bottom - chartArea.top,
      ) * 0.48;
    const inr = (v: number): string =>
      `₹${Math.round(v).toLocaleString('en-IN')}`;
    const truncate = (label: string): string => {
      if (ctx.measureText(label).width <= maxLabelWidth) return label;

      let visible = '';
      for (const character of label) {
        if (ctx.measureText(`${visible}${character}…`).width > maxLabelWidth) {
          break;
        }
        visible += character;
      }
      return `${visible}…`;
    };

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '400 11px Inter, sans-serif';
    const lines = entry
      ? [
          truncate(entry.label),
          inr(entry.valueInr),
          `${entry.value.toFixed(1)}%`,
        ]
      : [
          `${opts.totalCount} ${opts.countLabel}`,
          inr(opts.totalValueInr),
          '100%',
        ];

    ctx.fillStyle = opts.subColor;
    ctx.fillText(lines[0], centerX, centerY - 12);
    ctx.fillStyle = opts.textColor;
    ctx.font = '700 15px Inter, sans-serif';
    ctx.fillText(lines[1], centerX, centerY + 4);
    ctx.fillStyle = opts.primaryColor;
    ctx.font = '500 11px Inter, sans-serif';
    ctx.fillText(lines[2], centerX, centerY + 19);
    ctx.restore();
  },
};

@UntilDestroy()
@Component({
  selector: 'app-dashboard',
  imports: [
    CommonModule,
    RouterLink,
    ValueOrPlaceholderPipe,
    BaseChartDirective,
    MetricInfoSheetComponent,
  ],
  templateUrl: './dashboard.page.html',
  styleUrl: './dashboard.page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [DecimalPipe],
})
export class DashboardPage implements OnDestroy {
  private readonly document = inject<Document>(DOCUMENT);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly decimalPipe = inject(DecimalPipe);
  private readonly logger = inject(LOGGER);

  private readonly portfolioCompositionChart = viewChild(BaseChartDirective);

  private readonly portfolioPerformanceChartContainerRef =
    viewChild<ElementRef>('portfolioPerformanceChartContainer');
  private readonly portfolioPerformanceChartRef = viewChild<ElementRef>(
    'portfolioPerformanceChart',
  );
  private readonly totalReturnChartContainerRef = viewChild<ElementRef>(
    'totalReturnChartContainer',
  );
  private readonly totalReturnChartRef =
    viewChild<ElementRef>('totalReturnChart');

  public kpi$: Observable<Kpi>;

  public readonly activeChartPeriod = signal<Period>(Period.ONE_WEEK);

  public isPortfolioPerformanceChartLoading = true;
  public isPortfolioPerformanceChartInFullscreen = false;
  public isPortfolioPerformanceChartNoData = false;

  public hasPortfolio = false;

  public readonly portfolioColor = ChartUtils.colorGreen;
  public readonly niftyBenchmarkColor = ChartUtils.colorBlue;
  public readonly sensexBenchmarkColor = ChartUtils.colorYellow;

  public portfolioValuesByTime = new Map<string, number>();
  public niftyValuesByTime = new Map<string, number>();
  public sensexValuesByTime = new Map<string, number>();

  public latestPortfolioValue?: number;
  public latestNiftyValue?: number;
  public latestSensexValue?: number;

  public hoveredPortfolioValue?: number;
  public hoveredNiftyValue?: number;
  public hoveredSensexValue?: number;

  public readonly activeTotalReturnChartPeriod = signal<Period>(
    Period.ONE_WEEK,
  );

  public isTotalReturnChartLoading = true;
  public isTotalReturnChartInFullscreen = false;
  public isTotalReturnChartNoData = false;

  public isPortfolioCompositionChartLoading = true;
  public isPortfolioCompositionChartNoData = false;

  public readonly activeCompositionTab = signal<CompositionTab>('stocks');

  private compositionDatasets: Record<CompositionTab, CompositionDataset> = {
    stocks: { labels: [], data: [], backgroundColor: [] },
    sectors: { labels: [], data: [], backgroundColor: [] },
    marketCap: { labels: [], data: [], backgroundColor: [] },
  };

  private compositionOthers: Record<CompositionTab, CompositionEntry[]> = {
    stocks: [],
    sectors: [],
    marketCap: [],
  };

  private compositionEntriesByTab: Record<
    CompositionTab,
    CompositionListEntry[]
  > = {
    stocks: [],
    sectors: [],
    marketCap: [],
  };

  public readonly highlightedSliceIndex = signal<number | undefined>(undefined);

  public readonly doughnutPlugins = [centerTextPlugin];

  public readonly showCompositionOthers = signal(false);

  public readonly metricSheet = signal<'xirr' | 'twrr' | undefined>(undefined);

  public portfolioCompositionChartData: DoughnutChartData<
    ChartType.DOUGHNUT,
    number[],
    string | string[]
  > = {
    labels: [],
    datasets: [
      {
        ...ChartUtils.defaultDoughnutChartDataset,
        hoverOffset: 12,
        borderWidth: 3,
        hoverBorderWidth: 3,
      },
    ],
  };

  public portfolioCompositionChartOptions: ChartConfiguration<ChartType.DOUGHNUT>['options'] =
    ChartUtils.getDoughnutChartOptions(false, 60, (context) => {
      if (context.parsed === 0) return '';

      const value = this.decimalPipe.transform(context.parsed, '1.2-2');

      return `${context.label} — ${value ?? ''}%`;
    });

  public readonly Direction = Direction;
  public readonly Period = Period;
  public readonly ChartType = ChartType;

  private colorScheme = ColorScheme.DARK;

  private chart?: IChartApi;
  private totalReturnChart?: IChartApi;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private portfolioSeries?: ISeriesApi<any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private totalReturnSeries?: ISeriesApi<any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private niftySeries?: ISeriesApi<any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private sensexSeries?: ISeriesApi<any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private zeroLineSeries?: ISeriesApi<any>;
  private chartResizeObserver?: ResizeObserver;
  private chartResizeFrame?: number;
  private readonly observedChartElements = new Set<Element>();
  private readonly boundCrosshairHandler =
    this.chartCrosshairMoveEventHandler.bind(this);

  constructor() {
    const dashboardService = inject(DashboardService);
    const settingsService = inject(SettingsService);

    dashboardService.hasHoldings$
      .pipe(untilDestroyed(this))
      .subscribe((hasHoldings) => {
        this.hasPortfolio = hasHoldings;

        this.cdr.markForCheck();
      });

    settingsService.resize$.pipe(untilDestroyed(this)).subscribe(() => {
      if (this.resizeChart(this.chart, this.portfolioPerformanceChartRef())) {
        this.setChartPeriod(this.activeChartPeriod());
      }

      this.resizeChart(this.totalReturnChart, this.totalReturnChartRef());
    });

    settingsService.settings$
      .pipe(untilDestroyed(this), distinctUntilKeyChanged('theme'))
      .subscribe(() => this.rebuildCompositionDatasets());

    settingsService.settings$
      .pipe(untilDestroyed(this), distinctUntilKeyChanged('colorScheme'))
      .subscribe(({ colorScheme }) => {
        this.colorScheme = colorScheme;

        if (colorScheme && this.chart) {
          ChartUtils.applyChartColorScheme(this.chart, colorScheme);
        }
      });

    this.kpi$ = dashboardService.kpi$;

    toObservable(this.activeChartPeriod)
      .pipe(
        distinctUntilChanged(),
        tap(() => {
          if (this.chart) {
            this.chart.clearCrosshairPosition();

            this.chart.applyOptions({
              timeScale: {
                visible: false,
              },
              rightPriceScale: {
                visible: false,
              },
            });

            if (this.portfolioSeries) {
              this.portfolioSeries.setData([]);
            }

            if (this.niftySeries) {
              this.niftySeries.setData([]);
            }

            if (this.sensexSeries) {
              this.sensexSeries.setData([]);
            }

            this.hoveredPortfolioValue = undefined;
            this.hoveredNiftyValue = undefined;
            this.hoveredSensexValue = undefined;
          }

          this.isPortfolioPerformanceChartLoading = true;
        }),
        switchMap((period) => dashboardService.getPortfolioChart(period)),
        delay(100),
        untilDestroyed(this),
      )
      .subscribe((data) => {
        const portfolioData = data.portfolio;

        if (
          portfolioData.length > 0 ||
          data.nifty.length > 0 ||
          data.sensex.length > 0
        ) {
          this.isPortfolioPerformanceChartNoData = false;

          this.initPortfolioPerformanceChart(data);

          if (this.chart) {
            ChartUtils.applyChartColorScheme(this.chart, this.colorScheme);
          }
        } else {
          this.isPortfolioPerformanceChartNoData = true;
          this.portfolioValuesByTime = new Map();
          this.niftyValuesByTime = new Map();
          this.sensexValuesByTime = new Map();
          this.latestPortfolioValue = undefined;
          this.latestNiftyValue = undefined;
          this.latestSensexValue = undefined;
          this.hoveredPortfolioValue = undefined;
          this.hoveredNiftyValue = undefined;
          this.hoveredSensexValue = undefined;
        }

        this.isPortfolioPerformanceChartLoading = false;
        this.cdr.markForCheck();
      });

    toObservable(this.activeTotalReturnChartPeriod)
      .pipe(
        distinctUntilChanged(),
        tap(() => {
          if (this.totalReturnChart) {
            this.totalReturnChart.clearCrosshairPosition();

            this.totalReturnChart.applyOptions({
              timeScale: {
                visible: false,
              },
              rightPriceScale: {
                visible: false,
              },
            });

            if (this.totalReturnSeries) {
              this.totalReturnSeries.setData([]);
            }
          }

          this.isTotalReturnChartLoading = true;
        }),
        switchMap((period) => dashboardService.getTotalReturnChart(period)),
        delay(100),
        untilDestroyed(this),
      )
      .subscribe((data) => {
        if (data.length > 0) {
          this.isTotalReturnChartNoData = false;

          this.initTotalReturnChart(data);

          if (this.totalReturnSeries) {
            const changeDirection = MarketUtils.getDirection(
              data.length > 1
                ? data[data.length - 1].value - data[0].value
                : data[0].value,
            );

            this.totalReturnSeries.applyOptions({
              lineColor:
                changeDirection === Direction.UP ? '#22c55e' : '#ef4444',
              topColor:
                changeDirection === Direction.UP
                  ? 'rgba(34, 197, 94, 0.4)'
                  : 'rgba(239, 68, 68, 0.4)',
              bottomColor:
                changeDirection === Direction.UP
                  ? 'rgba(34, 197, 94, 0.1)'
                  : 'rgba(239, 68, 68, 0.1)',
            });
          }

          if (this.totalReturnChart) {
            ChartUtils.applyChartColorScheme(
              this.totalReturnChart,
              this.colorScheme,
            );
          }
        } else {
          this.isTotalReturnChartNoData = true;
        }

        this.isTotalReturnChartLoading = false;
        this.cdr.markForCheck();
      });

    combineLatest([
      dashboardService.getPortfolioComposition(),
      settingsService.settings$.pipe(
        distinctUntilKeyChanged('colorScheme'),
        tap(() => (this.isPortfolioCompositionChartLoading = true)),
      ),
    ])
      .pipe(untilDestroyed(this))
      .subscribe(
        ([
          {
            weight,
            stocks,
            stockEntries,
            stockOthers,
            sectors,
            sectorWeights,
            sectorEntries,
            sectorOthers,
            marketCaps,
            marketCapWeights,
            marketCapEntries,
          },
        ]) => {
          if (stocks.length > 0) {
            this.isPortfolioCompositionChartNoData = false;

            const withColors = (
              entries: CompositionEntry[],
            ): CompositionListEntry[] => {
              const colors = ChartUtils.fixedChartColors(
                entries.length,
                this.document.documentElement.classList.contains('dark')
                  ? ColorScheme.DARK
                  : ColorScheme.LIGHT,
              );

              return entries.map((entry, index) => ({
                ...entry,
                color:
                  entry.label === 'Others'
                    ? OTHERS_COLOR
                    : (colors[index] ?? OTHERS_COLOR),
              }));
            };
            const fallbackEntries = (
              labels: string[],
              values: number[],
            ): CompositionEntry[] =>
              labels.map((label, index) => ({
                label,
                value: values[index] ?? 0,
                valueInr: values[index] ?? 0,
                secondary: '',
                count: 1,
              }));
            const buildDataset = (
              entries: CompositionListEntry[],
            ): CompositionDataset => ({
              labels: entries.map((e) => e.label),
              data: entries.map((e) => e.value),
              backgroundColor: entries.map((e) => e.color),
            });

            const stockList = withColors(
              stockEntries?.length
                ? stockEntries
                : fallbackEntries(stocks, weight),
            );
            const sectorList = withColors(
              sectorEntries?.length
                ? sectorEntries
                : fallbackEntries(sectors, sectorWeights),
            );
            const marketCapList = withColors(
              marketCapEntries?.length
                ? marketCapEntries
                : fallbackEntries(marketCaps, marketCapWeights),
            );

            this.compositionEntriesByTab = {
              stocks: stockList,
              sectors: sectorList,
              marketCap: marketCapList,
            };
            this.compositionDatasets = {
              stocks: buildDataset(stockList),
              sectors: buildDataset(sectorList),
              marketCap: buildDataset(marketCapList),
            };
            this.compositionOthers = {
              stocks: stockOthers ?? [],
              sectors: sectorOthers ?? [],
              marketCap: [],
            };
            this.showCompositionOthers.set(false);

            this.updatePortfolioCompositionChart();
          } else {
            this.isPortfolioCompositionChartNoData = true;
          }

          this.isPortfolioCompositionChartLoading = false;
        },
      );
  }

  public setChartPeriod(period: Period): void {
    if (period) {
      this.activeChartPeriod.set(period);
    }
  }

  @HostListener('window:fullscreenchange')
  public onFullscreenChange(): void {
    const perfContainer =
      this.portfolioPerformanceChartContainerRef()?.nativeElement;
    const totalContainer = this.totalReturnChartContainerRef()?.nativeElement;
    const wasPerfFullscreen = this.isPortfolioPerformanceChartInFullscreen;
    const wasTotalFullscreen = this.isTotalReturnChartInFullscreen;

    const isPerfFullscreen = !!(
      perfContainer && this.document.fullscreenElement === perfContainer
    );
    const isTotalFullscreen = !!(
      totalContainer && this.document.fullscreenElement === totalContainer
    );
    const fullscreenStateChanged =
      this.isPortfolioPerformanceChartInFullscreen !== isPerfFullscreen ||
      this.isTotalReturnChartInFullscreen !== isTotalFullscreen;

    this.isPortfolioPerformanceChartInFullscreen = isPerfFullscreen;
    this.isTotalReturnChartInFullscreen = isTotalFullscreen;

    // The chart containers only pick up their fullscreen dimensions after the
    // `[ngClass]` bindings are applied. Render them before measuring so the
    // charts resize to the fullscreen (or restored) box instead of the stale
    // one they had when the event fired.
    if (fullscreenStateChanged) {
      this.cdr.detectChanges();
    }

    if (
      (isPerfFullscreen || wasPerfFullscreen) &&
      this.resizeChart(this.chart, this.portfolioPerformanceChartRef())
    ) {
      this.setChartPeriod(this.activeChartPeriod());
    }

    if (
      (isTotalFullscreen || wasTotalFullscreen) &&
      this.resizeChart(this.totalReturnChart, this.totalReturnChartRef())
    ) {
      this.setTotalReturnChartPeriod(this.activeTotalReturnChartPeriod());
    }
  }

  public toggleFullscreen(): void {
    if (this.document.fullscreenElement) {
      this.document.exitFullscreen();
    } else {
      const chartContainerRef = this.portfolioPerformanceChartContainerRef();
      if (chartContainerRef) {
        chartContainerRef.nativeElement
          .requestFullscreen()
          .then(() => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (screen.orientation as any)
              .lock('landscape')
              .catch((error: Error) => {
                this.logger.error(
                  `An error occurred while trying to lock screen orientation to landscape: ${error.message} (${error.name})`,
                );
              });

            this.cdr.markForCheck();
          })
          .catch((error: Error) => {
            this.logger.error(
              `An error occurred while trying to switch into fullscreen mode: ${error.message} (${error.name})`,
            );
          });
      }
    }
  }

  public toggleTotalReturnFullscreen(): void {
    if (this.document.fullscreenElement) {
      this.document.exitFullscreen();
    } else {
      const chartContainerRef = this.totalReturnChartContainerRef();
      if (chartContainerRef) {
        chartContainerRef.nativeElement
          .requestFullscreen()
          .then(() => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (screen.orientation as any)
              .lock('landscape')
              .catch((error: Error) => {
                this.logger.error(
                  `An error occurred while trying to lock screen orientation to landscape: ${error.message} (${error.name})`,
                );
              });

            this.cdr.markForCheck();
          })
          .catch((error: Error) => {
            this.logger.error(
              `An error occurred while trying to switch into fullscreen mode: ${error.message} (${error.name})`,
            );
          });
      }
    }
  }

  public ngOnDestroy(): void {
    if (this.chart) {
      this.chart.unsubscribeCrosshairMove(this.boundCrosshairHandler);
    }
    this.chartResizeObserver?.disconnect();
    if (this.chartResizeFrame !== undefined) {
      cancelAnimationFrame(this.chartResizeFrame);
    }
  }

  private chartCrosshairMoveEventHandler({ time }: MouseEventParams): void {
    if (time) {
      const key =
        typeof time === 'object'
          ? `${time.year}-${String(time.month).padStart(2, '0')}-${String(
              time.day,
            ).padStart(2, '0')}`
          : String(time);

      this.hoveredPortfolioValue = this.portfolioValuesByTime.get(key);
      this.hoveredNiftyValue = this.niftyValuesByTime.get(key);
      this.hoveredSensexValue = this.sensexValuesByTime.get(key);
    } else {
      this.hoveredPortfolioValue = undefined;
      this.hoveredNiftyValue = undefined;
      this.hoveredSensexValue = undefined;
    }

    this.cdr.markForCheck();
  }

  private initPortfolioPerformanceChart(
    data: PortfolioPerformanceChartData,
  ): void {
    const chartRef = this.portfolioPerformanceChartRef();
    if (chartRef?.nativeElement) {
      if (!this.chart) {
        const container = chartRef.nativeElement;
        this.chart = createChart(container, {
          layout: {
            attributionLogo: false,
            background: { color: 'transparent' },
          },
          grid: {
            horzLines: {
              visible: false,
            },
            vertLines: {
              visible: false,
            },
          },
          handleScroll: false, // TODO: Fix time scale not re-rending issue before enable scrolling
          handleScale: false,
          timeScale: {
            lockVisibleTimeRangeOnResize: true,
            timeVisible: false,
            secondsVisible: false,
          },
        });

        this.chart.subscribeCrosshairMove(this.boundCrosshairHandler);
      }

      if (!this.portfolioSeries) {
        this.portfolioSeries = this.chart.addSeries(LineSeries, {
          color: this.portfolioColor,
          lineWidth: 2,
          lineType: LineType.Curved,
          priceLineVisible: false,
          lastValueVisible: false,
        });
      }

      if (!this.niftySeries) {
        this.niftySeries = this.chart.addSeries(LineSeries, {
          color: this.niftyBenchmarkColor,
          lineWidth: 2,
          lineType: LineType.Curved,
          priceLineVisible: false,
          lastValueVisible: false,
        });
      }

      if (!this.sensexSeries) {
        this.sensexSeries = this.chart.addSeries(LineSeries, {
          color: this.sensexBenchmarkColor,
          lineWidth: 2,
          lineType: LineType.Curved,
          priceLineVisible: false,
          lastValueVisible: false,
        });
      }

      if (!this.zeroLineSeries) {
        this.zeroLineSeries = this.chart.addSeries(LineSeries, {
          color: '#9ca3af',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        });
      }

      this.portfolioSeries.setData(data.portfolio);
      this.niftySeries.setData(data.nifty);
      this.sensexSeries.setData(data.sensex);

      const zeroSource = data.portfolio.length
        ? data.portfolio
        : data.nifty.length
          ? data.nifty
          : data.sensex;
      this.zeroLineSeries.setData(
        zeroSource.length
          ? [
              { time: zeroSource[0].time, value: 0 },
              {
                time: zeroSource[zeroSource.length - 1].time,
                value: 0,
              },
            ]
          : [],
      );
      this.observeChartResize(chartRef.nativeElement);

      this.portfolioValuesByTime = new Map(
        data.portfolio.map((point) => [String(point.time), point.value]),
      );
      this.niftyValuesByTime = new Map(
        data.nifty.map((point) => [String(point.time), point.value]),
      );
      this.sensexValuesByTime = new Map(
        data.sensex.map((point) => [String(point.time), point.value]),
      );
      this.latestPortfolioValue =
        data.portfolio.length > 0
          ? data.portfolio[data.portfolio.length - 1].value
          : undefined;
      this.latestNiftyValue =
        data.nifty.length > 0
          ? data.nifty[data.nifty.length - 1].value
          : undefined;
      this.latestSensexValue =
        data.sensex.length > 0
          ? data.sensex[data.sensex.length - 1].value
          : undefined;
      this.hoveredPortfolioValue = undefined;
      this.hoveredNiftyValue = undefined;
      this.hoveredSensexValue = undefined;

      this.chart.timeScale().fitContent();

      this.setChartPeriod(this.activeChartPeriod());
    }
  }

  public setCompositionTab(tab: CompositionTab): void {
    this.activeCompositionTab.set(tab);
    this.showCompositionOthers.set(false);
    this.updatePortfolioCompositionChart();
  }

  public compositionListEntries(): CompositionListEntry[] {
    return this.compositionEntriesByTab[this.activeCompositionTab()];
  }

  public compositionChipLabel(): string {
    const entries = this.compositionListEntries();
    if (!entries.length) return '';

    const fmt = (v: number): string => `${Number(v.toFixed(1))}`;
    const tab = this.activeCompositionTab();

    if (tab === 'marketCap') {
      const first = entries[0];

      return `${first.label} anchor = ${fmt(first.value)}% (${first.count} stocks)`;
    }

    const hasOthers = this.compositionOthersEntries().length > 0;
    const topSum = entries
      .filter((e) => e.label !== 'Others')
      .slice(0, 5)
      .reduce((sum, e) => sum + e.value, 0);

    if (tab === 'stocks') {
      return hasOthers
        ? `Top 5 holdings = ${fmt(topSum)}%`
        : `All holdings = 100%`;
    }

    const topCount = entries
      .filter((e) => e.label !== 'Others')
      .reduce((sum, e) => sum + e.count, 0);

    return hasOthers
      ? `Top 5 sectors = ${fmt(topSum)}% (${topCount} stocks)`
      : `All sectors = 100% (${topCount} stocks)`;
  }

  public highlightSlice(index?: number): void {
    this.highlightedSliceIndex.set(index);
    const chart = this.portfolioCompositionChart()?.chart;
    if (chart) {
      chart.setActiveElements(
        index === undefined ? [] : [{ datasetIndex: 0, index }],
      );
      chart.update();
    }
  }

  public compositionOthersEntries(): CompositionEntry[] {
    return this.compositionOthers[this.activeCompositionTab()];
  }

  public othersValueInrTotal(): number {
    return this.compositionOthersEntries().reduce(
      (sum, entry) => sum + entry.valueInr,
      0,
    );
  }

  public othersTotal(): number {
    return this.compositionOthersEntries().reduce(
      (sum, entry) => sum + entry.value,
      0,
    );
  }

  public getSection(card: KpiCard, label: string): KpiCardSection | undefined {
    return card.sections?.find((section) => section.label === label);
  }

  public directionTextClass(direction: Direction | undefined): string {
    if (direction === Direction.UP) {
      return 'text-green-600 dark:text-green-300';
    }
    if (direction === Direction.DOWN) {
      return 'text-red-600 dark:text-red-500';
    }

    return '';
  }

  public chipClass(section: KpiCardSection): string {
    if (section.change?.direction === Direction.UP) {
      return 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300';
    }
    if (section.change?.direction === Direction.DOWN) {
      return 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300';
    }

    return 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300';
  }

  public openMetricSheet(metric: 'xirr' | 'twrr'): void {
    this.metricSheet.set(metric);
  }

  public closeMetricSheet(): void {
    this.metricSheet.set(undefined);
  }

  public toggleCompositionOthers(): void {
    this.showCompositionOthers.update((v) => !v);
  }

  private rebuildCompositionDatasets(): void {
    const scheme = this.document.documentElement.classList.contains('dark')
      ? ColorScheme.DARK
      : ColorScheme.LIGHT;

    for (const tab of ['stocks', 'sectors', 'marketCap'] as const) {
      const entries = this.compositionEntriesByTab[tab];
      const colors = ChartUtils.fixedChartColors(entries.length, scheme);
      const colored = entries.map((entry, index) => ({
        ...entry,
        color:
          entry.label === 'Others'
            ? OTHERS_COLOR
            : (colors[index] ?? OTHERS_COLOR),
      }));
      this.compositionEntriesByTab[tab] = colored;
      this.compositionDatasets[tab] = {
        labels: colored.map((e) => e.label),
        data: colored.map((e) => e.value),
        backgroundColor: colored.map((e) => e.color),
      };
    }

    this.updatePortfolioCompositionChart();
  }

  private updatePortfolioCompositionChart(): void {
    const activeDataset = this.compositionDatasets[this.activeCompositionTab()];
    const entries = this.compositionListEntries();
    const options = this.portfolioCompositionChartOptions;

    if (options?.plugins?.tooltip) {
      options.plugins.tooltip.enabled = false;
    }
    if (options) {
      (
        options.plugins as unknown as {
          centerText?: CenterTextOptions;
        }
      ).centerText = {
        entries,
        totalCount:
          this.activeCompositionTab() === 'sectors'
            ? entries.filter((e) => e.label !== 'Others').length +
              this.compositionOthersEntries().length
            : this.activeCompositionTab() === 'marketCap'
              ? entries.length
              : entries.reduce((sum, e) => sum + e.count, 0),
        totalValueInr: entries.reduce((sum, e) => sum + e.valueInr, 0),
        countLabel:
          this.activeCompositionTab() === 'stocks'
            ? 'stocks'
            : this.activeCompositionTab() === 'sectors'
              ? 'sectors'
              : 'categories',
        textColor: this.document.documentElement.classList.contains('dark')
          ? '#f9fafb'
          : '#111827',
        subColor: this.document.documentElement.classList.contains('dark')
          ? '#9ca3af'
          : '#6b7280',
        primaryColor: getComputedStyle(this.document.documentElement)
          .getPropertyValue(
            this.document.documentElement.classList.contains('dark')
              ? '--color-primary-300'
              : '--color-primary-700',
          )
          .trim(),
      };
      options.onHover = (_event, elements) => {
        const index = elements[0]?.index;
        // Hovering the Others slice must not highlight the accordion.
        this.highlightedSliceIndex.set(
          index !== undefined &&
            this.compositionListEntries()[index]?.label === 'Others'
            ? undefined
            : index,
        );
      };
    }

    this.portfolioCompositionChartData.labels = activeDataset.labels;
    this.portfolioCompositionChartData.datasets[0].data = activeDataset.data;
    this.portfolioCompositionChartData.datasets[0].backgroundColor =
      activeDataset.backgroundColor;
    // Border in the card background colour creates a uniform radial
    // gap between arcs (dataset `spacing` widens towards the outside).
    this.portfolioCompositionChartData.datasets[0].borderColor =
      this.document.documentElement.classList.contains('dark')
        ? '#1f2937'
        : '#ffffff';

    const chart = this.portfolioCompositionChart();
    if (chart?.chart) {
      (
        chart.chart as unknown as { $centerText?: CenterTextOptions }
      ).$centerText = (
        options?.plugins as unknown as {
          centerText?: CenterTextOptions;
        }
      )?.centerText;
    }
    if (chart) {
      chart.update();
    }
  }

  public setTotalReturnChartPeriod(period: Period): void {
    if (period) {
      this.activeTotalReturnChartPeriod.set(period);
    }
  }

  private initTotalReturnChart(data: ChartData[]): void {
    const chartRef = this.totalReturnChartRef();
    if (chartRef?.nativeElement) {
      if (!this.totalReturnChart) {
        this.totalReturnChart = createChart(chartRef.nativeElement, {
          layout: {
            attributionLogo: false,
            background: { color: 'transparent' },
          },
          grid: {
            horzLines: {
              visible: false,
            },
            vertLines: {
              visible: false,
            },
          },
          handleScroll: false,
          handleScale: false,
          timeScale: {
            lockVisibleTimeRangeOnResize: true,
            timeVisible: false,
            secondsVisible: false,
          },
        });
      }

      this.totalReturnChart.applyOptions({
        timeScale: {
          timeVisible: false,
        },
      });

      if (!this.totalReturnSeries) {
        this.totalReturnSeries = this.totalReturnChart.addSeries(AreaSeries, {
          lineWidth: 1,
          lineType: LineType.Curved,
        });
      }

      this.totalReturnSeries.setData(data);
      this.observeChartResize(chartRef.nativeElement);

      this.totalReturnChart.timeScale().fitContent();

      this.setTotalReturnChartPeriod(this.activeTotalReturnChartPeriod());
    }
  }

  /**
   * Keep chart canvases matched to their containers on every layout
   * change (fullscreen transitions settle after the event fires, which
   * previously left charts cut off at the bottom).
   */
  private observeChartResize(element: Element): void {
    if (!this.chartResizeObserver) {
      this.chartResizeObserver = new ResizeObserver(() => {
        this.scheduleChartResize();
      });
    }
    if (!this.observedChartElements.has(element)) {
      this.observedChartElements.add(element);
      this.chartResizeObserver.observe(element);
    }
  }

  private scheduleChartResize(): void {
    if (this.chartResizeFrame !== undefined) return;
    this.chartResizeFrame = requestAnimationFrame(() => {
      this.chartResizeFrame = undefined;
      this.resizeChart(this.chart, this.portfolioPerformanceChartRef());
      this.resizeChart(this.totalReturnChart, this.totalReturnChartRef());
    });
  }

  /**
   * Resizes a Lightweight Charts instance to its container and refits the
   * visible data. Returns false when the chart or its container is missing.
   */
  private resizeChart(
    chart: IChartApi | undefined,
    chartRef: ElementRef | undefined,
  ): boolean {
    const container = chartRef?.nativeElement;

    if (!chart || !container) {
      return false;
    }

    chart.resize(container.offsetWidth, container.offsetHeight);
    chart.timeScale().fitContent();

    return true;
  }
}
