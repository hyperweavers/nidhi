import { ScrollingModule } from '@angular/cdk/scrolling';
import { CommonModule } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  OnDestroy,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Dropdown } from 'flowbite';
import {
  BehaviorSubject,
  Observable,
  combineLatest,
  debounceTime,
  distinctUntilChanged,
  map,
  share,
  skip,
} from 'rxjs';

import { UntilDestroy, untilDestroyed } from '@ngneat/until-destroy';
import {
  MetricInfoKind,
  MetricInfoSheetComponent,
} from '../../components/metric-info-sheet/metric-info-sheet.component';
import { StockIconComponent } from '../../components/stock-icon/stock-icon.component';
import { Constants } from '../../constants';
import { Flowbite } from '../../decorators/flowbite.decorator';
import { Direction } from '../../models/market';
import { Holding, Portfolio } from '../../models/portfolio';
import { ValueOrPlaceholderPipe } from '../../pipes/value-or-placeholder.pipe';
import { DashboardService } from '../../services/dashboard.service';
import { PortfolioService } from '../../services/portfolio.service';

enum PortfolioFilter {
  NONE = 'none',
  DAY_GAINERS = 'day_gainers',
  DAY_LOSERS = 'day_losers',
  OVERALL_GAINERS = 'overall_gainers',
  OVERALL_LOSERS = 'overall_losers',
  XIRR_GAINERS = 'xirr_gainers',
  XIRR_LOSERS = 'xirr_losers',
  TWRR_GAINERS = 'twrr_gainers',
  TWRR_LOSERS = 'twrr_losers',
}

enum PortfolioSortType {
  NAME = 'name',
  DAY_PROFIT_LOSS = 'daily_profit_loss',
  OVERALL_PROFIT_LOSS = 'overall_profit_loss',
  XIRR = 'xirr',
  TWRR = 'twrr',
}

enum PortfolioSortOrder {
  ASC = 'asc',
  DSC = 'dsc',
}

@Flowbite()
@UntilDestroy()
@Component({
  selector: 'app-portfolio',
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    ScrollingModule,
    ValueOrPlaceholderPipe,
    StockIconComponent,
    MetricInfoSheetComponent,
  ],
  templateUrl: './portfolio.page.html',
  styleUrl: './portfolio.page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortfolioPage implements AfterViewInit, OnDestroy {
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  public portfolio$: Observable<Portfolio>;

  private portfolioSearchQuery$: Observable<string>;

  private portfolioFilter$ = new BehaviorSubject<PortfolioFilter>(
    PortfolioFilter.NONE,
  );
  private portfolioSort$ = new BehaviorSubject<
    [PortfolioSortType, PortfolioSortOrder]
  >([PortfolioSortType.DAY_PROFIT_LOSS, PortfolioSortOrder.DSC]);

  public readonly Routes = Constants.routes;
  public readonly Direction = Direction;
  public readonly PortfolioFilter = PortfolioFilter;
  public readonly PortfolioSortType = PortfolioSortType;
  public readonly PortfolioSortOrder = PortfolioSortOrder;

  public readonly portfolioSearchQuery = signal('');

  public readonly metricSheet = signal<MetricInfoKind | undefined>(undefined);

  /** Sticky toolbar+table section height: viewport minus app header/footer (incl. PWA banner inside header). */
  public readonly tableSectionHeight = signal('calc(100dvh - 116px)');

  private tableHeightObserver?: ResizeObserver;

  private readonly holdingsTableRef =
    viewChild<ElementRef<HTMLElement>>('holdingsTable');
  private readonly holdingsHeaderRef = viewChild<ElementRef<HTMLElement>>(
    'holdingsTableHeader',
  );

  /** Explicit pixel height for the virtual-scroll viewport (table height minus header row). */
  public readonly holdingsViewportHeight = signal<number | undefined>(
    undefined,
  );

  private holdingsViewportObserver?: ResizeObserver;

  public openMetricSheet(metric: MetricInfoKind): void {
    this.metricSheet.set(metric);
  }

  public closeMetricSheet(): void {
    this.metricSheet.set(undefined);
  }

  /** Stable row identity for the virtual scroll (survives live-price emissions). */
  public trackByHolding(_index: number, holding: Holding): string {
    return holding.id || holding.vendorCode?.etm?.primary || holding.name;
  }

  /** Holding weight in the portfolio (% of total market value). */
  public getHoldingWeightPercent(
    holding: Holding,
    totalMarketValue: number,
  ): number | undefined {
    if (!totalMarketValue || totalMarketValue <= 0) return undefined;

    return ((holding.marketValue || 0) / totalMarketValue) * 100;
  }

  private readonly dashboardService = inject(DashboardService);

  /** Per-holding TWRR fractions keyed by ETM company id. */
  public readonly holdingTwrrs = toSignal(
    this.dashboardService.getHoldingTwrrs$(),
    { initialValue: new Map<string, number>() },
  );

  /** Portfolio trailing-5Y TWRR (fraction). */
  public readonly portfolioTwrr = toSignal(
    this.dashboardService.getPortfolioTwrr$(),
    { initialValue: undefined },
  );

  private sortDropdown?: Dropdown;
  private filterDropdown?: Dropdown;

  constructor() {
    const portfolioService = inject(PortfolioService);

    // Keep the virtual-scroll viewport at a fixed pixel height derived
    // from its table container, instead of relying on flex sizing
    // through the measured sticky-section chain (flaky on mobile when
    // the browser chrome shows/hides and 100dvh changes).
    effect(() => {
      const table = this.holdingsTableRef()?.nativeElement;
      const header = this.holdingsHeaderRef()?.nativeElement;
      if (!table || !header) return;

      const measure = (): void => {
        const height = Math.floor(table.clientHeight - header.offsetHeight);
        if (height > 0) this.holdingsViewportHeight.set(height);
      };

      measure();
      this.holdingsViewportObserver?.disconnect();
      if (typeof ResizeObserver === 'undefined') return;
      this.holdingsViewportObserver = new ResizeObserver(measure);
      this.holdingsViewportObserver.observe(table);
      this.holdingsViewportObserver.observe(header);
    });

    this.portfolioSearchQuery$ = toObservable(this.portfolioSearchQuery).pipe(
      debounceTime(Constants.configs.defaults.SEARCH_DEBOUNCE_TIME),
      distinctUntilChanged(),
    );

    this.portfolio$ = combineLatest([
      portfolioService.portfolio$,
      this.portfolioFilter$,
      this.portfolioSort$,
      this.portfolioSearchQuery$,
    ]).pipe(
      map(([portfolio, filter, [type, order], query]) => ({
        ...portfolio,
        holdings: portfolio.holdings
          .filter(
            (holding) =>
              holding.quantity &&
              holding.quantity > 0 &&
              holding.name.toLowerCase().includes(query.toLowerCase()),
          )
          .filter((holding) => {
            switch (filter) {
              case PortfolioFilter.DAY_GAINERS:
                return holding.quote?.nse?.change?.direction === Direction.UP;

              case PortfolioFilter.DAY_LOSERS:
                return holding.quote?.nse?.change?.direction === Direction.DOWN;

              case PortfolioFilter.OVERALL_GAINERS:
                return holding.totalProfitLoss?.direction === Direction.UP;

              case PortfolioFilter.OVERALL_LOSERS:
                return holding.totalProfitLoss?.direction === Direction.DOWN;

              case PortfolioFilter.XIRR_GAINERS:
                return (this.getHoldingXirrPercent(holding) ?? 0) > 0;

              case PortfolioFilter.XIRR_LOSERS:
                return (this.getHoldingXirrPercent(holding) ?? 0) < 0;

              case PortfolioFilter.TWRR_GAINERS:
                return (this.getHoldingTwrrPercent(holding) ?? 0) > 0;

              case PortfolioFilter.TWRR_LOSERS:
                return (this.getHoldingTwrrPercent(holding) ?? 0) < 0;

              default:
                return true;
            }
          })
          .sort((h1, h2) => {
            switch (type) {
              case PortfolioSortType.NAME:
                return order === PortfolioSortOrder.ASC
                  ? h1.name.localeCompare(h2.name)
                  : h2.name.localeCompare(h1.name);

              case PortfolioSortType.DAY_PROFIT_LOSS:
                return order === PortfolioSortOrder.ASC
                  ? (h1.quote?.nse?.change?.percentage || 0) -
                      (h2.quote?.nse?.change?.percentage || 0)
                  : (h2.quote?.nse?.change?.percentage || 0) -
                      (h1.quote?.nse?.change?.percentage || 0);

              case PortfolioSortType.OVERALL_PROFIT_LOSS:
                return order === PortfolioSortOrder.ASC
                  ? (h1.totalProfitLoss?.percentage || 0) -
                      (h2.totalProfitLoss?.percentage || 0)
                  : (h2.totalProfitLoss?.percentage || 0) -
                      (h1.totalProfitLoss?.percentage || 0);

              case PortfolioSortType.XIRR:
                return this.compareOptionalPercent(
                  this.getHoldingXirrPercent(h1),
                  this.getHoldingXirrPercent(h2),
                  order,
                );

              case PortfolioSortType.TWRR:
                return this.compareOptionalPercent(
                  this.getHoldingTwrrPercent(h1),
                  this.getHoldingTwrrPercent(h2),
                  order,
                );
            }
          }),
      })),
      share(),
    );

    this.portfolioSearchQuery$
      .pipe(skip(1), untilDestroyed(this))
      .subscribe(() => this.syncQueryParams());

    this.restoreFromQueryParams();
  }

  private isYoungerThan30Days(holding: Holding): boolean {
    const firstDate = Math.min(
      ...(holding.transactions ?? []).map((t) => t.date),
    );

    return (
      !Number.isFinite(firstDate) ||
      Date.now() - firstDate < 30 * 24 * 60 * 60 * 1000
    );
  }

  /** Per-holding lifetime XIRR %; hidden for holdings younger than 30 days (D15). */
  public getHoldingXirrPercent(holding: Holding): number | undefined {
    if (holding.xirr === undefined || this.isYoungerThan30Days(holding)) {
      return undefined;
    }

    return holding.xirr * 100;
  }

  /** Per-holding trailing TWRR %; hidden for holdings younger than 30 days. */
  public getHoldingTwrrPercent(holding: Holding): number | undefined {
    const twrr = this.holdingTwrrs().get(
      holding.vendorCode?.etm?.primary ?? '',
    );
    if (twrr === undefined || this.isYoungerThan30Days(holding)) {
      return undefined;
    }

    return twrr * 100;
  }

  /** Portfolio trailing TWRR % for the top summary card. */
  public getPortfolioTwrrPercent(): number | undefined {
    const twrr = this.portfolioTwrr();
    return twrr === undefined ? undefined : twrr * 100;
  }

  private observeTableChrome(): void {
    this.measureTableSectionHeight();
    if (typeof ResizeObserver === 'undefined') return;
    this.tableHeightObserver = new ResizeObserver(() => {
      this.measureTableSectionHeight();
    });
    const header = document.querySelector('header');
    const footer = document.querySelector('footer');
    if (header) this.tableHeightObserver.observe(header);
    if (footer) this.tableHeightObserver.observe(footer);
  }

  private measureTableSectionHeight(): void {
    const headerHeight =
      document.querySelector('header')?.getBoundingClientRect().height ?? 64;
    const footerHeight =
      document.querySelector('footer')?.getBoundingClientRect().height ?? 52;
    this.tableSectionHeight.set(
      `calc(100dvh - ${Math.round(headerHeight + footerHeight)}px)`,
    );
  }

  public ngOnDestroy(): void {
    this.tableHeightObserver?.disconnect();
    this.holdingsViewportObserver?.disconnect();
  }

  /** Green for non-negative %, red for negative %, default colour when hidden. */
  public percentColorClass(percent: number | undefined): string {
    if (percent === undefined) return '';
    return percent >= 0
      ? 'text-green-500 dark:text-green-400'
      : 'text-red-600 dark:text-red-500';
  }

  private compareOptionalPercent(
    a: number | undefined,
    b: number | undefined,
    order: PortfolioSortOrder,
  ): number {
    if (a === undefined && b === undefined) return 0;
    if (a === undefined) return 1;
    if (b === undefined) return -1;

    return order === PortfolioSortOrder.ASC ? a - b : b - a;
  }

  public ngAfterViewInit(): void {
    this.observeTableChrome();
    setTimeout(
      () => this.initFlowbiteInstances(),
      Constants.configs.defaults.FLOWBITE_INITIALIZATION_DELAY,
    );
  }

  public filterPortfolio(filter: PortfolioFilter): void {
    this.portfolioFilter$.next(filter);
    this.syncQueryParams();
    this.filterDropdown?.hide();
  }

  public clearPortfolioFilters(): void {
    this.portfolioFilter$.next(PortfolioFilter.NONE);
    this.syncQueryParams();
    this.filterDropdown?.hide();
  }

  public sortPortfolio(
    type: PortfolioSortType,
    order: PortfolioSortOrder,
  ): void {
    this.portfolioSort$.next([type, order]);
    this.syncQueryParams();
    this.sortDropdown?.hide();
  }

  public clearFiltersAndSort(): void {
    const [sortType, sortOrder] = this.portfolioSort$.getValue();
    const filter = this.portfolioFilter$.getValue();

    if (
      sortType !== PortfolioSortType.DAY_PROFIT_LOSS ||
      sortOrder !== PortfolioSortOrder.DSC ||
      filter !== PortfolioFilter.NONE ||
      this.portfolioSearchQuery()
    ) {
      this.portfolioFilter$.next(PortfolioFilter.NONE);
      this.portfolioSort$.next([
        PortfolioSortType.DAY_PROFIT_LOSS,
        PortfolioSortOrder.DSC,
      ]);
      this.portfolioSearchQuery.set('');

      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: {},
        replaceUrl: true,
      });

      this.sortDropdown?.hide();
      this.filterDropdown?.hide();
    }
  }

  private restoreFromQueryParams(): void {
    const params = this.route.snapshot.queryParamMap;
    const sortType = params.get('sortType') as PortfolioSortType | null;
    const sortOrder = params.get('sortOrder') as PortfolioSortOrder | null;

    if (
      sortType &&
      sortOrder &&
      Object.values(PortfolioSortType).includes(sortType) &&
      Object.values(PortfolioSortOrder).includes(sortOrder)
    ) {
      this.portfolioSort$.next([sortType, sortOrder]);
    }

    const filter = params.get('filter') as PortfolioFilter | null;

    if (filter && Object.values(PortfolioFilter).includes(filter)) {
      this.portfolioFilter$.next(filter);
    }

    const search = params.get('search');

    if (search) {
      this.portfolioSearchQuery.set(search);
    }
  }

  private syncQueryParams(): void {
    const [sortType, sortOrder] = this.portfolioSort$.getValue();
    const filter = this.portfolioFilter$.getValue();
    const search = this.portfolioSearchQuery();
    const queryParams: Record<string, string> = {};

    if (
      sortType !== PortfolioSortType.DAY_PROFIT_LOSS ||
      sortOrder !== PortfolioSortOrder.DSC
    ) {
      queryParams['sortType'] = sortType;
      queryParams['sortOrder'] = sortOrder;
    }

    if (filter !== PortfolioFilter.NONE) {
      queryParams['filter'] = filter;
    }

    if (search) {
      queryParams['search'] = search;
    }

    this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      replaceUrl: true,
    });
  }

  private initFlowbiteInstances(): void {
    const sortEl = document.getElementById('sortDropdown');
    const sortBtn = document.getElementById('sortDropdownButton');
    if (sortBtn && sortEl) {
      this.sortDropdown = new Dropdown(sortEl, sortBtn);
    }

    const filterEl = document.getElementById('filterDropdown');
    const filterBtn = document.getElementById('filterDropdownButton');
    if (filterBtn && filterEl) {
      this.filterDropdown = new Dropdown(filterEl, filterBtn);
    }
  }
}
