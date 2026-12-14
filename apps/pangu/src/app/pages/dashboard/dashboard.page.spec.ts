import { CommonModule, DecimalPipe } from '@angular/common';
import { Directive, Input } from '@angular/core';
import {
  ComponentFixture,
  fakeAsync,
  TestBed,
  tick,
} from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { By } from '@angular/platform-browser';
import userEvent from '@testing-library/user-event';
import { BehaviorSubject, Observable, of, Subject } from 'rxjs';

import { provideRouter } from '@angular/router';
import { LOGGER } from '@nidhi/shared-logger';
import {
  ChartData,
  Period,
  PortfolioPerformanceChartData,
} from '../../models/chart';
import { Kpi, KpiCard } from '../../models/kpi';
import { Direction, Status } from '../../models/market';
import { ColorScheme } from '../../models/settings';
import { ValueOrPlaceholderPipe } from '../../pipes/value-or-placeholder.pipe';
import { MarketService } from '../../services/core/market.service';
import { SettingsService } from '../../services/core/settings.service';
import { DashboardService } from '../../services/dashboard.service';
import { DashboardPage } from './dashboard.page';

jest.mock('lightweight-charts', () => {
  const mArea = {
    applyOptions: jest.fn(),
    setData: jest.fn(),
  };
  const mChart = {
    addSeries: jest.fn().mockReturnValue(mArea),
    applyOptions: jest.fn(),
    resize: jest.fn(),
    timeScale: jest.fn().mockReturnValue({ fitContent: jest.fn() }),
    clearCrosshairPosition: jest.fn(),
    subscribeCrosshairMove: jest.fn(),
    unsubscribeCrosshairMove: jest.fn(),
  };
  return {
    createChart: jest.fn().mockReturnValue(mChart),
    AreaSeries: 'Area',
    LineSeries: 'Line',
    LineType: { Curved: 'curved' },
  };
});

@Directive({ selector: '[routerLink]', standalone: true }) // eslint-disable-line @angular-eslint/directive-selector
class MockRouterLink {
  @Input() routerLink?: unknown;
}

@Directive({ selector: 'canvas[baseChart]', standalone: true }) // eslint-disable-line @angular-eslint/directive-selector
class MockBaseChartDirective {
  @Input() type?: string;
  @Input() data?: unknown;
  @Input() options?: unknown;
  update = jest.fn();
}

function createKpiCards(): KpiCard[] {
  return [
    {
      id: 'portfolio.day',
      title: 'Portfolio',
      subtitle: 'Day',
      value: 100000,
      change: { direction: Direction.UP, percentage: 1.5, value: 1500 },
      advance: { percentage: 60, value: 50 },
      decline: { percentage: 40, value: 30 },
      routeLink: 'portfolio',
    },
    {
      id: 'nifty',
      title: 'Nifty 50',
      value: 22000,
      change: { direction: Direction.DOWN, percentage: -0.5, value: -110 },
      advance: { percentage: 55, value: 28 },
      decline: { percentage: 45, value: 22 },
    },
  ];
}

const mockCompositionData = {
  weight: [60, 40],
  stocks: ['Stock A', 'Stock B'],
  sectors: ['Technology', 'Finance'],
  sectorWeights: [50, 50],
  marketCaps: ['Large Cap', 'Mid Cap'],
  marketCapWeights: [70, 30],
};

const mockChartData: ChartData[] = [
  { time: '2024-01-01', value: 100 },
  { time: '2024-01-02', value: 110 },
];

const mockPerformanceData: PortfolioPerformanceChartData = {
  portfolio: mockChartData,
  nifty: [
    { time: '2024-01-01', value: 0 },
    { time: '2024-01-02', value: 2.5 },
  ],
  sensex: [
    { time: '2024-01-01', value: 0 },
    { time: '2024-01-02', value: -1.5 },
  ],
};

const defaultSettings = {
  theme: 'dark',
  colorScheme: ColorScheme.DARK,
  refreshInterval: 30000,
};

function getMw() {
  return jest.requireMock('lightweight-charts');
}

describe('DashboardPage', () => {
  let component: DashboardPage;
  let fixture: ComponentFixture<DashboardPage>;
  let dashboardServiceSpy: {
    kpi$: Subject<Kpi>;
    hasHoldings$: Observable<boolean>;
    getPortfolioComposition: jest.Mock;
    getPortfolioChart: jest.Mock;
    getTotalReturnChart: jest.Mock;
  };
  let marketServiceSpy: {
    marketStatus$: Subject<{
      status: Status;
      lastUpdated: number;
      startTime: number;
      endTime: number;
    }>;
  };

  const marketStatusSubject = new Subject<{
    status: Status;
    lastUpdated: number;
    startTime: number;
    endTime: number;
  }>();
  const settingsSubject = new BehaviorSubject(defaultSettings);
  const resizeSubject = new Subject<Event>();
  const kpiSubject = new Subject<Kpi>();
  const hasHoldingsSubject = new BehaviorSubject(true);

  async function createFixture() {
    await TestBed.configureTestingModule({
      imports: [DashboardPage],
      providers: [
        provideRouter([]),
        { provide: DashboardService, useValue: dashboardServiceSpy },
        { provide: MarketService, useValue: marketServiceSpy },
        {
          provide: SettingsService,
          useValue: {
            settings$: settingsSubject.asObservable(),
            resize$: resizeSubject.asObservable(),
          },
        },
        {
          provide: LOGGER,
          useValue: {
            captureException: jest.fn(),
            error: jest.fn(),
            warn: jest.fn(),
            info: jest.fn(),
          },
        },
      ],
    }).compileComponents();

    TestBed.overrideComponent(DashboardPage, {
      set: {
        imports: [
          CommonModule,
          FormsModule,
          MockRouterLink,
          ValueOrPlaceholderPipe,
          MockBaseChartDirective,
        ],
      },
    });
  }

  beforeEach(async () => {
    jest.clearAllMocks();
    hasHoldingsSubject.next(true);

    dashboardServiceSpy = {
      kpi$: kpiSubject,
      hasHoldings$: hasHoldingsSubject.asObservable(),
      getPortfolioComposition: jest
        .fn()
        .mockReturnValue(of(mockCompositionData)),
      getPortfolioChart: jest.fn().mockReturnValue(of(mockPerformanceData)),
      getTotalReturnChart: jest.fn().mockReturnValue(of(mockChartData)),
    };

    marketServiceSpy = {
      marketStatus$: marketStatusSubject,
    };

    await createFixture();

    fixture = TestBed.createComponent(DashboardPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('KPI cards', () => {
    it('should show loading state when kpi$ has not emitted', () => {
      const loading = fixture.debugElement.query(By.css('[role="status"]'));
      expect(loading).toBeTruthy();
    });

    it('should render KPI cards when kpi$ emits data', () => {
      kpiSubject.next({ cards: createKpiCards() });
      fixture.detectChanges();

      const cards = fixture.debugElement.queryAll(By.css('.grid > div'));
      expect(cards.length).toBe(2);

      const titleEls = fixture.debugElement.queryAll(By.css('h3'));
      expect(titleEls[0].nativeElement.textContent).toContain('Portfolio');
      expect(titleEls[1].nativeElement.textContent).toContain('Nifty 50');
    });

    it('should show subtitle when card has one', () => {
      kpiSubject.next({ cards: createKpiCards() });
      fixture.detectChanges();

      const subtitle = fixture.debugElement.query(By.css('h3 span'));
      expect(subtitle.nativeElement.textContent).toContain('Day');
    });

    it('should render change indicator', () => {
      kpiSubject.next({ cards: createKpiCards() });
      fixture.detectChanges();

      const changeEls = fixture.debugElement.queryAll(By.css('p span'));
      expect(changeEls[0].nativeElement.textContent).toContain('%');
    });

    it('should show nothing when kpi.cards is empty', () => {
      kpiSubject.next({ cards: [] });
      fixture.detectChanges();

      const cards = fixture.debugElement.queryAll(By.css('.grid > div'));
      expect(cards.length).toBe(0);
    });

    it('should handle KPI card with missing optional fields', () => {
      kpiSubject.next({
        cards: [{ id: 'minimal', title: 'Minimal' }],
      });
      fixture.detectChanges();

      const titleEl = fixture.debugElement.query(By.css('h3'));
      expect(titleEl.nativeElement.textContent).toContain('Minimal');
    });
  });

  function renderedFixture() {
    kpiSubject.next({ cards: createKpiCards() });
    fixture.detectChanges();
    return fixture;
  }

  describe('Portfolio Performance Chart', () => {
    it('should start with loading state', () => {
      expect(component.isPortfolioPerformanceChartLoading).toBe(true);
    });

    it('should create chart when data arrives', () => {
      kpiSubject.next({ cards: createKpiCards() });
      fixture.detectChanges();
      const data: PortfolioPerformanceChartData = {
        portfolio: [
          { time: '2024-01-01', value: 100 },
          { time: '2024-01-02', value: 110 },
        ],
        nifty: [],
        sensex: [],
      };
      component['initPortfolioPerformanceChart'](data);

      expect(getMw().createChart).toHaveBeenCalled();
      expect(getMw().createChart().addSeries).toHaveBeenCalled();
    });

    it('should create line series with portfolio, nifty and sensex colors', () => {
      kpiSubject.next({ cards: createKpiCards() });
      fixture.detectChanges();
      component['initPortfolioPerformanceChart'](mockPerformanceData);

      const addSeries = getMw().createChart().addSeries;
      expect(addSeries).toHaveBeenCalledTimes(3);
      expect(addSeries).toHaveBeenCalledWith(
        'Line',
        expect.objectContaining({
          color: '#63993D',
          priceLineVisible: false,
          lastValueVisible: false,
        }),
      );
      expect(addSeries).toHaveBeenCalledWith(
        'Line',
        expect.objectContaining({
          color: '#0066CC',
          priceLineVisible: false,
          lastValueVisible: false,
        }),
      );
      expect(addSeries).toHaveBeenCalledWith(
        'Line',
        expect.objectContaining({
          color: '#FACA15',
          priceLineVisible: false,
          lastValueVisible: false,
        }),
      );
    });

    it('should show each series value at the hovered date on crosshair move', () => {
      kpiSubject.next({ cards: createKpiCards() });
      fixture.detectChanges();
      component['initPortfolioPerformanceChart'](mockPerformanceData);

      expect(component.portfolioValuesByTime.get('2024-01-02')).toBe(110);
      expect(component.niftyValuesByTime.get('2024-01-02')).toBe(2.5);
      expect(component.sensexValuesByTime.get('2024-01-02')).toBe(-1.5);

      // Latest values are shown in the legend by default
      expect(component.latestPortfolioValue).toBe(110);
      expect(component.latestNiftyValue).toBe(2.5);
      expect(component.latestSensexValue).toBe(-1.5);
      component['cdr'].markForCheck();
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Portfolio:110.00%');

      component['chartCrosshairMoveEventHandler']({
        time: { year: 2024, month: 1, day: 2 },
      } as never);
      expect(component.hoveredPortfolioValue).toBe(110);
      expect(component.hoveredNiftyValue).toBe(2.5);
      expect(component.hoveredSensexValue).toBe(-1.5);

      component['chartCrosshairMoveEventHandler']({} as never);
      expect(component.hoveredPortfolioValue).toBeUndefined();
      expect(component.hoveredNiftyValue).toBeUndefined();
      expect(component.hoveredSensexValue).toBeUndefined();
    });

    it('should hide performance and composition sections when portfolio is empty', () => {
      renderedFixture();
      hasHoldingsSubject.next(false);
      fixture.detectChanges();

      const text = fixture.nativeElement.textContent as string;
      expect(text).not.toContain('Portfolio Performance');
      expect(text).not.toContain('Portfolio Composition');
    });

    it('should re-use existing chart and series when already created', () => {
      kpiSubject.next({ cards: createKpiCards() });
      fixture.detectChanges();
      const mw = getMw();
      const chart = mw.createChart();
      const series = mw.createChart().addSeries();
      component['chart'] = chart;
      component['portfolioSeries'] = series;
      mw.createChart.mockClear();

      const data: PortfolioPerformanceChartData = {
        portfolio: [
          { time: '2024-01-01', value: 100 },
          { time: '2024-01-05', value: 110 },
        ],
        nifty: [],
        sensex: [],
      };
      component['initPortfolioPerformanceChart'](data);

      expect(mw.createChart).not.toHaveBeenCalled();
      expect(series.setData).toHaveBeenCalledWith(data.portfolio);
    });

    it('should show no data state when chart data empty', (done) => {
      dashboardServiceSpy.getPortfolioChart.mockReturnValue(
        of({ portfolio: [], nifty: [], sensex: [] }),
      );
      fixture = TestBed.createComponent(DashboardPage);
      component = fixture.componentInstance;
      kpiSubject.next({ cards: createKpiCards() });
      fixture.detectChanges();
      setTimeout(() => {
        expect(component.isPortfolioPerformanceChartNoData).toBe(true);
        expect(component.isPortfolioPerformanceChartLoading).toBe(false);
        done();
      }, 200);
    });

    it('should call getPortfolioChart with correct period on button click', () => {
      renderedFixture();
      dashboardServiceSpy.getPortfolioChart.mockClear();

      const buttons = fixture.debugElement.queryAll(By.css('button'));
      const oneMonthBtn = buttons.find(
        (b) => b.nativeElement.textContent.trim() === '1M',
      );
      expect(oneMonthBtn).toBeTruthy();
      oneMonthBtn!.nativeElement.click();
      fixture.detectChanges();

      expect(component.activeChartPeriod()).toBe(Period.ONE_MONTH);
      expect(dashboardServiceSpy.getPortfolioChart).toHaveBeenCalledWith(
        Period.ONE_MONTH,
      );
    });

    it('should mark loading true when period changes', fakeAsync(() => {
      renderedFixture();
      component.isPortfolioPerformanceChartLoading = false;
      component.setChartPeriod(Period.ONE_MONTH);
      tick();
      fixture.detectChanges();
      expect(component.isPortfolioPerformanceChartLoading).toBe(true);
    }));

    it('should clear all series when period changes after chart creation', (done) => {
      renderedFixture();
      component['initPortfolioPerformanceChart'](mockPerformanceData);
      const series = getMw().createChart().addSeries();
      (series.setData as jest.Mock).mockClear();

      component.setChartPeriod(Period.ONE_YEAR);
      fixture.detectChanges();
      setTimeout(() => {
        expect(series.setData).toHaveBeenCalledWith([]);
        done();
      }, 300);
    });

    it('should show chart when only benchmark data arrives', (done) => {
      dashboardServiceSpy.getPortfolioChart.mockReturnValue(
        of({
          portfolio: [],
          nifty: [{ time: '2024-01-01', value: 0 }],
          sensex: [],
        }),
      );
      renderedFixture();
      getMw().createChart.mockClear();
      component.setChartPeriod(Period.ONE_MONTH);
      setTimeout(() => {
        expect(component.isPortfolioPerformanceChartNoData).toBe(false);
        expect(getMw().createChart).toHaveBeenCalled();
        done();
      }, 300);
    });

    it('should resize chart on settings resize event', () => {
      renderedFixture();
      resizeSubject.next(new Event('resize'));
      fixture.detectChanges();
      expect(component['chart']).toBeUndefined();
    });

    it('should resize chart when chart exists on resize event', () => {
      renderedFixture();
      const chart = getMw().createChart();
      component['chart'] = chart;
      resizeSubject.next(new Event('resize'));
      fixture.detectChanges();
      expect(chart.resize).toHaveBeenCalled();
    });

    it('should resize the total return chart on settings resize event', () => {
      renderedFixture();
      const chart = getMw().createChart();
      component['totalReturnChart'] = chart;
      resizeSubject.next(new Event('resize'));
      fixture.detectChanges();
      expect(chart.resize).toHaveBeenCalled();
    });

    it('should react to settings color scheme change', () => {
      renderedFixture();
      component['chart'] = getMw().createChart();
      getMw().createChart().applyOptions.mockClear();
      settingsSubject.next({
        ...defaultSettings,
        colorScheme: ColorScheme.LIGHT,
      });
      fixture.detectChanges();
      expect(getMw().createChart().applyOptions).toHaveBeenCalled();
    });

    it('should render all period buttons in the DOM', () => {
      renderedFixture();
      const periodLabels = ['1W', '1M', '3M', '6M', '1Y', '5Y'];
      const buttons = fixture.debugElement.queryAll(By.css('button'));
      for (const label of periodLabels) {
        expect(
          buttons.find((b) => b.nativeElement.textContent.trim() === label),
        ).toBeTruthy();
      }
    });
  });

  describe('Portfolio Total Return Chart', () => {
    it('should default to ONE_WEEK and create the chart on data arrival', () => {
      expect(component.activeTotalReturnChartPeriod()).toBe(Period.ONE_WEEK);
      kpiSubject.next({ cards: createKpiCards() });
      fixture.detectChanges();
      component['initTotalReturnChart'](mockChartData);

      expect(getMw().createChart).toHaveBeenCalled();
      expect(component['totalReturnSeries'].setData).toHaveBeenCalledWith(
        mockChartData,
      );
    });

    it('should re-init with timeVisible false for non-1D periods', () => {
      renderedFixture();
      component['initTotalReturnChart'](mockChartData);
      component.activeTotalReturnChartPeriod.set(Period.ONE_MONTH);
      component['initTotalReturnChart'](mockChartData);

      expect(component['totalReturnChart'].applyOptions).toHaveBeenCalledWith({
        timeScale: { timeVisible: false },
      });
    });

    it('should clear the total return series when its period changes', (done) => {
      renderedFixture();
      component['initTotalReturnChart'](mockChartData);
      const series = component['totalReturnSeries'];
      (series.setData as jest.Mock).mockClear();

      component.setTotalReturnChartPeriod(Period.ONE_MONTH);
      fixture.detectChanges();
      setTimeout(() => {
        expect(series.setData).toHaveBeenCalledWith([]);
        done();
      }, 300);
    });

    it('should show no data state when total return data empty', (done) => {
      dashboardServiceSpy.getTotalReturnChart.mockReturnValue(of([]));
      fixture = TestBed.createComponent(DashboardPage);
      component = fixture.componentInstance;
      kpiSubject.next({ cards: createKpiCards() });
      fixture.detectChanges();
      setTimeout(() => {
        expect(component.isTotalReturnChartNoData).toBe(true);
        expect(component.isTotalReturnChartLoading).toBe(false);
        done();
      }, 200);
    });
  });

  describe('Portfolio Composition Chart', () => {
    it('should set composition chart data from service', () => {
      expect(component.isPortfolioCompositionChartLoading).toBe(false);
      expect(component.isPortfolioCompositionChartNoData).toBe(false);
      expect(component.portfolioCompositionChartData.labels).toEqual([
        'Stock A',
        'Stock B',
      ]);
      expect(component.portfolioCompositionChartData.datasets[0].data).toEqual([
        60, 40,
      ]);
    });

    it('should show no data when composition has empty stocks', () => {
      dashboardServiceSpy.getPortfolioComposition.mockReturnValue(
        of({
          weight: [],
          stocks: [],
          sectors: [],
          sectorWeights: [],
          marketCaps: [],
          marketCapWeights: [],
        }),
      );
      fixture = TestBed.createComponent(DashboardPage);
      component = fixture.componentInstance;
      fixture.detectChanges();
      expect(component.isPortfolioCompositionChartNoData).toBe(true);
      expect(component.isPortfolioCompositionChartLoading).toBe(false);
    });

    it('should update chart composition when baseChart directive exists', () => {
      const updateSpy = jest.fn();
      component['portfolioCompositionChart'] = () =>
        ({ update: updateSpy }) as any;
      component['updatePortfolioCompositionChart']();
      expect(updateSpy).toHaveBeenCalled();
    });

    it('should switch composition datasets by tab', () => {
      component.setCompositionTab('sectors');
      expect(component.activeCompositionTab()).toBe('sectors');
      expect(component.portfolioCompositionChartData.labels).toEqual([
        'Technology',
        'Finance',
      ]);
      expect(component.portfolioCompositionChartData.datasets[0].data).toEqual([
        50, 50,
      ]);

      component.setCompositionTab('marketCap');
      expect(component.portfolioCompositionChartData.labels).toEqual([
        'Large Cap',
        'Mid Cap',
      ]);
      expect(component.portfolioCompositionChartData.datasets[0].data).toEqual([
        70, 30,
      ]);
    });

    it('should format tooltip labels for portfolio composition chart', () => {
      const labelCallback = (component.portfolioCompositionChartOptions as any)
        .plugins.tooltip.callbacks.label;

      const stockResult = labelCallback({
        parsed: 60,
        label: 'Stock A',
        datasetIndex: 0,
      });
      expect(stockResult).toContain('Stock A');
      expect(stockResult).toContain('60');

      const sectorResult = labelCallback({
        parsed: 50,
        label: 'Technology',
        datasetIndex: 1,
      });
      expect(sectorResult).toContain('Technology');

      const marketCapResult = labelCallback({
        parsed: 30,
        label: 'Large Cap',
        datasetIndex: 2,
      });
      expect(marketCapResult).toContain('Large Cap');

      const zeroResult = labelCallback({
        parsed: 0,
        label: 'Empty',
        datasetIndex: 0,
      });
      expect(zeroResult).toBe('');
    });
  });

  describe('Period switching', () => {
    it('should default to ONE_WEEK and update activeChartPeriod signal', () => {
      expect(component.activeChartPeriod()).toBe(Period.ONE_WEEK);
      component.setChartPeriod(Period.ONE_YEAR);
      expect(component.activeChartPeriod()).toBe(Period.ONE_YEAR);
    });

    it('should not update signal when period is falsy', () => {
      component.setChartPeriod(Period.ONE_MONTH);
      component.setChartPeriod(undefined as unknown as Period);
      expect(component.activeChartPeriod()).toBe(Period.ONE_MONTH);
    });
  });

  describe('Fullscreen', () => {
    beforeEach(() => {
      Object.defineProperty(document, 'fullscreenElement', {
        writable: true,
        configurable: true,
        value: null,
      });
      Object.defineProperty(screen, 'orientation', {
        writable: true,
        configurable: true,
        value: { lock: jest.fn().mockResolvedValue(undefined) },
      });
    });

    it('should set flag true when entering fullscreen', () => {
      const el = document.createElement('div');
      Object.defineProperty(
        component,
        'portfolioPerformanceChartContainerRef',
        { writable: true, value: () => ({ nativeElement: el }) },
      );
      Object.defineProperty(document, 'fullscreenElement', {
        writable: true,
        configurable: true,
        value: el,
      });
      component.onFullscreenChange();
      expect(component.isPortfolioPerformanceChartInFullscreen).toBe(true);
      expect(component.isTotalReturnChartInFullscreen).toBe(false);
    });

    it('should set flag false when exiting fullscreen', () => {
      component.isPortfolioPerformanceChartInFullscreen = true;
      Object.defineProperty(document, 'fullscreenElement', {
        writable: true,
        configurable: true,
        value: null,
      });
      component.onFullscreenChange();
      expect(component.isPortfolioPerformanceChartInFullscreen).toBe(false);
    });

    it('should resize chart on fullscreen change when chart exists', () => {
      renderedFixture();
      const chart = getMw().createChart();
      component['chart'] = chart;
      component.isPortfolioPerformanceChartInFullscreen = true;
      component.onFullscreenChange();
      expect(chart.resize).toHaveBeenCalled();
    });

    it('should resize total return chart on fullscreen change when it exists', () => {
      renderedFixture();
      const chart = getMw().createChart();
      component['totalReturnChart'] = chart;
      component.isTotalReturnChartInFullscreen = true;
      component.onFullscreenChange();
      expect(chart.resize).toHaveBeenCalled();
    });

    it('should render the fullscreen layout before resizing the chart', () => {
      renderedFixture();
      const chartEl = component['totalReturnChartRef']()
        .nativeElement as HTMLElement;
      Object.defineProperty(chartEl, 'offsetWidth', {
        configurable: true,
        get: () => (chartEl.classList.contains('flex-1') ? 800 : 300),
      });
      Object.defineProperty(chartEl, 'offsetHeight', {
        configurable: true,
        get: () => (chartEl.classList.contains('flex-1') ? 600 : 320),
      });

      const containerEl =
        component['totalReturnChartContainerRef']().nativeElement;
      Object.defineProperty(document, 'fullscreenElement', {
        writable: true,
        configurable: true,
        value: containerEl,
      });

      const chart = getMw().createChart();
      chart.resize.mockClear();
      component['totalReturnChart'] = chart;

      component.onFullscreenChange();

      expect(component.isTotalReturnChartInFullscreen).toBe(true);
      expect(chart.resize).toHaveBeenCalledWith(800, 600);
    });

    it('should call requestFullscreen when not in fullscreen', () => {
      const el = document.createElement('div');
      el.requestFullscreen = jest.fn().mockResolvedValue(undefined);
      Object.defineProperty(
        component,
        'portfolioPerformanceChartContainerRef',
        { writable: true, value: () => ({ nativeElement: el }) },
      );
      component.toggleFullscreen();
      expect(el.requestFullscreen).toHaveBeenCalled();
    });

    it('should call exitFullscreen when already in fullscreen', () => {
      Object.defineProperty(document, 'fullscreenElement', {
        writable: true,
        configurable: true,
        value: document.createElement('div'),
      });
      document.exitFullscreen = jest.fn();
      component.toggleFullscreen();
      expect(document.exitFullscreen).toHaveBeenCalled();
    });

    it('should log error when requestFullscreen fails', async () => {
      const el = document.createElement('div');
      el.requestFullscreen = jest
        .fn()
        .mockRejectedValue(new Error('fullscreen error'));
      Object.defineProperty(
        component,
        'portfolioPerformanceChartContainerRef',
        { writable: true, value: () => ({ nativeElement: el }) },
      );
      const logger = TestBed.inject(LOGGER);
      component.toggleFullscreen();
      await new Promise((r) => setTimeout(r, 0));
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining('fullscreen error'),
      );
    });

    it('should log error when screen orientation lock fails', async () => {
      const el = document.createElement('div');
      el.requestFullscreen = jest.fn().mockResolvedValue(undefined);
      Object.defineProperty(
        component,
        'portfolioPerformanceChartContainerRef',
        { writable: true, value: () => ({ nativeElement: el }) },
      );
      (screen.orientation as any).lock = jest
        .fn()
        .mockRejectedValue(new Error('orientation error'));
      const logger = TestBed.inject(LOGGER);
      component.toggleFullscreen();
      await new Promise((r) => setTimeout(r, 0));
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining('orientation'),
      );
    });

    it('should not call requestFullscreen when chartContainerRef is undefined', () => {
      Object.defineProperty(
        component,
        'portfolioPerformanceChartContainerRef',
        { writable: true, value: () => undefined },
      );
      component.toggleFullscreen();
      expect(document.exitFullscreen).not.toHaveBeenCalled();
    });

    it('should call requestFullscreen on the total return container', () => {
      const el = document.createElement('div');
      el.requestFullscreen = jest.fn().mockResolvedValue(undefined);
      Object.defineProperty(component, 'totalReturnChartContainerRef', {
        writable: true,
        value: () => ({ nativeElement: el }),
      });
      component.toggleTotalReturnFullscreen();
      expect(el.requestFullscreen).toHaveBeenCalled();
    });

    it('should exit fullscreen from the total return toggle when already fullscreen', () => {
      Object.defineProperty(document, 'fullscreenElement', {
        writable: true,
        configurable: true,
        value: document.createElement('div'),
      });
      document.exitFullscreen = jest.fn();
      component.toggleTotalReturnFullscreen();
      expect(document.exitFullscreen).toHaveBeenCalled();
    });

    it('should not call requestFullscreen when total return container is undefined', () => {
      Object.defineProperty(component, 'totalReturnChartContainerRef', {
        writable: true,
        value: () => undefined,
      });
      component.toggleTotalReturnFullscreen();
      expect(document.exitFullscreen).not.toHaveBeenCalled();
    });
  });

  describe('portfolioCompositionChartOptions tooltip label', () => {
    let labelCallback: (context: {
      parsed: number;
      datasetIndex: number;
      label: string;
    }) => string;

    beforeEach(() => {
      labelCallback = (component.portfolioCompositionChartOptions as any)
        .plugins.tooltip.callbacks.label;
    });

    it('should return empty string when parsed is 0', () => {
      const result = labelCallback({
        parsed: 0,
        datasetIndex: 0,
        label: 'Stock A',
      });
      expect(result).toBe('');
    });

    it('should return label and value for datasetIndex 0', () => {
      const result = labelCallback({
        parsed: 60,
        datasetIndex: 0,
        label: 'Stock A',
      });
      expect(result).toBe('Stock A — 60.00%');
    });

    it('should return label and value for datasetIndex 1', () => {
      const result = labelCallback({
        parsed: 50,
        datasetIndex: 1,
        label: 'Technology',
      });
      expect(result).toBe('Technology — 50.00%');
    });

    it('should return label and value for other datasetIndex', () => {
      const result = labelCallback({
        parsed: 70,
        datasetIndex: 2,
        label: 'Large Cap',
      });
      expect(result).toBe('Large Cap — 70.00%');
    });
  });

  describe('HostListener', () => {
    it('should handle window fullscreenchange event', () => {
      const spy = jest.spyOn(component, 'onFullscreenChange');
      window.dispatchEvent(new Event('fullscreenchange'));
      expect(spy).toHaveBeenCalled();
    });
  });

  describe('user interactions', () => {
    it('should change chart period when 1W button is clicked', async () => {
      kpiSubject.next({ cards: createKpiCards() });
      fixture.detectChanges();
      const weekBtn = Array.from(
        fixture.nativeElement.querySelectorAll('[role="group"] button'),
      ).find((b: HTMLButtonElement) => b.textContent.trim() === '1W');
      expect(weekBtn).toBeTruthy();
      const user = userEvent.setup();
      await user.click(weekBtn!);
      fixture.detectChanges();
      expect(component.activeChartPeriod()).toBe(Period.ONE_WEEK);
    });

    it('should change chart period when 3M button is clicked', async () => {
      kpiSubject.next({ cards: createKpiCards() });
      fixture.detectChanges();
      const btn = Array.from(
        fixture.nativeElement.querySelectorAll('[role="group"] button'),
      ).find((b: HTMLButtonElement) => b.textContent.trim() === '3M');
      expect(btn).toBeTruthy();
      const user = userEvent.setup();
      await user.click(btn!);
      fixture.detectChanges();
      expect(component.activeChartPeriod()).toBe(Period.THREE_MONTHS);
    });
  });

  describe('chart tooltip', () => {
    it('should return formatted tooltip for stock dataset', () => {
      const options = component.portfolioCompositionChartOptions as any;
      const cb = options.plugins.tooltip.callbacks.label;
      const result = cb({
        parsed: 60,
        label: 'Stock A',
        datasetIndex: 0,
      } as any);
      expect(result).toContain('Stock A');
      expect(result).toContain('60');
    });

    it('should return formatted tooltip for sector dataset', () => {
      const options = component.portfolioCompositionChartOptions as any;
      const cb = options.plugins.tooltip.callbacks.label;
      const result = cb({ parsed: 40, label: 'Tech', datasetIndex: 1 } as any);
      expect(result).toContain('Tech');
    });

    it('should return formatted tooltip for market cap dataset', () => {
      const options = component.portfolioCompositionChartOptions as any;
      const cb = options.plugins.tooltip.callbacks.label;
      const result = cb({
        parsed: 30,
        label: 'Large Cap',
        datasetIndex: 2,
      } as any);
      expect(result).toContain('Large Cap');
    });

    it('should return empty string when parsed is 0', () => {
      const options = component.portfolioCompositionChartOptions as any;
      const cb = options.plugins.tooltip.callbacks.label;
      const result = cb({
        parsed: 0,
        label: 'Stock A',
        datasetIndex: 0,
      } as any);
      expect(result).toBe('');
    });

    it('should return empty label when DecimalPipe returns null', () => {
      const spy = jest
        .spyOn(DecimalPipe.prototype, 'transform')
        .mockReturnValue(null);
      try {
        const options = component.portfolioCompositionChartOptions as any;
        const cb = options.plugins.tooltip.callbacks.label;
        const result = cb({
          parsed: 60,
          label: 'Stock A',
          datasetIndex: 0,
        } as any);
        expect(result).toBe('Stock A — %');
      } finally {
        spy.mockRestore();
      }
    });
  });
});
