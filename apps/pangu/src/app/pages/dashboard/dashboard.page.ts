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
import { ChartConfiguration, ChartData as DoughnutChartData } from 'chart.js';
import {
  AreaSeries,
  createChart,
  IChartApi,
  ISeriesApi,
  LineSeries,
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

import {
  ChartData,
  ChartType,
  Period,
  PortfolioPerformanceChartData,
} from '../../models/chart';
import { Kpi } from '../../models/kpi';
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

@UntilDestroy()
@Component({
  selector: 'app-dashboard',
  imports: [
    CommonModule,
    RouterLink,
    ValueOrPlaceholderPipe,
    BaseChartDirective,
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

  public portfolioCompositionChartData: DoughnutChartData<
    ChartType.DOUGHNUT,
    number[],
    string | string[]
  > = {
    labels: [],
    datasets: [
      {
        ...ChartUtils.defaultDoughnutChartDataset,
        borderWidth: 1,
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
            sectors,
            sectorWeights,
            marketCaps,
            marketCapWeights,
          },
          { colorScheme },
        ]) => {
          if (stocks.length > 0) {
            this.isPortfolioCompositionChartNoData = false;

            const buildDataset = (
              labels: string[],
              data: number[],
            ): CompositionDataset => ({
              labels,
              data,
              backgroundColor: ChartUtils.generateChartColors(
                labels.length,
                colorScheme,
              ),
            });

            this.compositionDatasets = {
              stocks: buildDataset(stocks, weight),
              sectors: buildDataset(sectors, sectorWeights),
              marketCap: buildDataset(marketCaps, marketCapWeights),
            };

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

      this.portfolioSeries.setData(data.portfolio);
      this.niftySeries.setData(data.nifty);
      this.sensexSeries.setData(data.sensex);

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
    this.updatePortfolioCompositionChart();
  }

  private updatePortfolioCompositionChart(): void {
    const activeDataset = this.compositionDatasets[this.activeCompositionTab()];

    this.portfolioCompositionChartData.labels = activeDataset.labels;
    this.portfolioCompositionChartData.datasets[0].data = activeDataset.data;
    this.portfolioCompositionChartData.datasets[0].backgroundColor =
      activeDataset.backgroundColor;

    const chart = this.portfolioCompositionChart();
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

      this.totalReturnChart.timeScale().fitContent();

      this.setTotalReturnChartPeriod(this.activeTotalReturnChartPeriod());
    }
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
