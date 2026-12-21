import { provideHttpClient, withXhr } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import {
  ComponentFixture,
  fakeAsync,
  TestBed,
  tick,
} from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { LOGGER } from '@nidhi/shared-logger';
import { BehaviorSubject, of } from 'rxjs';

import { PendingCorporateEvent } from '../../models/corporate-action';
import { Direction } from '../../models/market';
import {
  Holding,
  Transaction,
  TransactionEditContext,
  TransactionType,
} from '../../models/portfolio';
import { CorporateActionService } from '../../services/core/corporate-action.service';
import { MarketService } from '../../services/core/market.service';
import { StorageService } from '../../services/core/storage.service';
import {
  TransactionItem,
  TransactionSortType,
  TransactionsPage,
} from './transactions.page';

@Component({
  selector: 'app-transaction-drawer',
  template: '',
  standalone: true,
})
class MockTransactionDrawerComponent {
  @Input() mode!: string;
  @Input() editContext?: TransactionEditContext;
  @Input() drawerId!: string;
  @Output() saved = new EventEmitter<void>();
  @Output() closed = new EventEmitter<void>();
}

const mockHolding: Holding = {
  id: 'h1',
  name: 'Reliance Industries',
  scripCode: { isin: 'INE002A01018', nse: 'RELIANCE', bse: '500325' },
  vendorCode: {
    etm: { primary: 'RELIANCE', chart: 'RELIANCE' },
    mc: { primary: 'mc-rel' },
  },
  quote: {
    nse: {
      price: 2500,
      change: { direction: Direction.UP, percentage: 1.5, value: 37.5 },
      close: 2462.5,
    },
  },
  transactions: [
    {
      id: 't1',
      type: TransactionType.BUY,
      date: 1700000000000,
      price: 2000,
      quantity: 10,
      charges: 50,
    },
  ],
  quantity: 10,
  averagePrice: 2005,
  investment: 20050,
  marketValue: 25000,
  totalProfitLoss: { direction: Direction.UP, percentage: 24.69, value: 4950 },
};

const mockSellHolding: Holding = {
  id: 'h2',
  name: 'TCS',
  scripCode: { isin: 'INE467B01029', nse: 'TCS', bse: '532540' },
  vendorCode: {
    etm: { primary: 'TCS', chart: 'TCS' },
    mc: { primary: 'mc-tcs' },
  },
  quote: {
    nse: {
      price: 3500,
      change: { direction: Direction.DOWN, percentage: -0.8, value: -28 },
      close: 3528,
    },
  },
  transactions: [
    {
      id: 't2',
      type: TransactionType.SELL,
      date: 1690000000000,
      price: 3200,
      quantity: 5,
      charges: 30,
    },
  ],
  quantity: 5,
  averagePrice: 3206,
  investment: 16030,
  marketValue: 17500,
  totalProfitLoss: { direction: Direction.UP, percentage: 9.17, value: 1470 },
};

describe('TransactionsPage', () => {
  let component: TransactionsPage;
  let fixture: ComponentFixture<TransactionsPage>;
  let stocksSubject: BehaviorSubject<Holding[]>;
  let mockMarketService: jest.Mocked<Partial<MarketService>>;
  let mockStorageService: jest.Mocked<Partial<StorageService>>;
  let mockRouter: jest.Mocked<Partial<Router>>;

  const loggerStub = () => ({
    captureException: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    info: jest.fn(),
  });

  const marketServiceStub = () => mockMarketService;
  const storageServiceStub = () => mockStorageService;
  const routerStub = () => mockRouter;

  function createComponent(): void {
    fixture = TestBed.createComponent(TransactionsPage);
    component = fixture.componentInstance;
  }

  function detectChangesAndTick(): void {
    fixture.detectChanges();
    tick();
    tick(300);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    stocksSubject = new BehaviorSubject<Holding[]>([mockHolding]);

    mockMarketService = {
      search: jest.fn().mockReturnValue(of([])),
      getStocks: jest.fn().mockReturnValue(of([])),
      getStock: jest.fn().mockReturnValue(of(null)),
      searchSecondary: jest.fn().mockReturnValue(of([])),
    } as unknown as jest.Mocked<Partial<MarketService>>;

    mockStorageService = {
      stocks$: stocksSubject.asObservable(),
      deleteTransaction: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<Partial<StorageService>>;

    mockRouter = {
      navigate: jest.fn(),
    };

    (window as any).FlowbiteInstances = {
      getInstance: jest.fn().mockReturnValue({ hide: jest.fn() }),
    };

    await TestBed.configureTestingModule({
      imports: [TransactionsPage, MockTransactionDrawerComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: LOGGER, useFactory: loggerStub },
        { provide: MarketService, useFactory: marketServiceStub },
        {
          provide: CorporateActionService,
          useValue: {
            refreshNow: jest.fn().mockResolvedValue(undefined),
            rejectEvent: jest.fn().mockResolvedValue(undefined),
            applyEvent: jest.fn().mockResolvedValue(undefined),
          },
        },
        { provide: StorageService, useFactory: storageServiceStub },
        { provide: Router, useFactory: routerStub },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: { get: jest.fn().mockReturnValue(null) },
            },
          },
        },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('creation', () => {
    it('should create', fakeAsync(() => {
      createComponent();
      detectChangesAndTick();
      expect(component).toBeTruthy();
    }));
  });

  describe('transactions rendering', () => {
    it('should render transactions list', fakeAsync(() => {
      createComponent();
      detectChangesAndTick();

      const viewport = fixture.nativeElement.querySelector(
        'cdk-virtual-scroll-viewport',
      );
      expect(viewport).toBeTruthy();

      component.transactions$.subscribe((items) => {
        expect(items.length).toBe(1);
        expect(items[0].stockName).toBe('Reliance Industries');
      });
    }));

    it('should show empty state when no transactions', fakeAsync(() => {
      stocksSubject.next([]);
      createComponent();
      detectChangesAndTick();

      const statusEl = fixture.nativeElement.querySelector('[role="status"]');
      expect(statusEl.textContent).toContain('No transactions found!');
    }));

    it('should handle empty holdings gracefully', fakeAsync(() => {
      stocksSubject.next([]);
      createComponent();
      detectChangesAndTick();

      const statusEl = fixture.nativeElement.querySelector('[role="status"]');
      expect(statusEl).toBeTruthy();
      expect(statusEl.textContent).toContain('No transactions found!');
      expect(component.transactions$).toBeDefined();
    }));
  });

  describe('filter', () => {
    beforeEach(fakeAsync(() => {
      createComponent();
      detectChangesAndTick();
    }));

    it('should filter by buy', () => {
      component.filterTransactions('buy' as any);
      expect((component as any).filter$.getValue()).toBe('buy');
      expect(mockRouter.navigate).toHaveBeenCalled();
    });

    it('should filter by sell', () => {
      component.filterTransactions('sell' as any);
      expect((component as any).filter$.getValue()).toBe('sell');
      expect(mockRouter.navigate).toHaveBeenCalled();
    });

    it('should clear filter', () => {
      component.filterTransactions('buy' as any);
      component.clearFilter();
      expect((component as any).filter$.getValue()).toBe('all');
      expect(mockRouter.navigate).toHaveBeenCalledTimes(2);
    });

    it('should hide filter dropdown when filtering', () => {
      const hideMock = jest.fn();
      (component as any).filterDropdown = { hide: hideMock };
      component.filterTransactions('buy' as any);
      expect(hideMock).toHaveBeenCalled();
    });

    it('should hide filter dropdown when clearing filter', () => {
      const hideMock = jest.fn();
      (component as any).filterDropdown = { hide: hideMock };
      component.clearFilter();
      expect(hideMock).toHaveBeenCalled();
    });

    it('should handle null filterDropdown on filterTransactions', () => {
      (component as any).filterDropdown = undefined;
      expect(() => component.filterTransactions('buy' as any)).not.toThrow();
    });

    it('should handle null filterDropdown on clearFilter', () => {
      (component as any).filterDropdown = undefined;
      expect(() => component.clearFilter()).not.toThrow();
    });
  });

  describe('sort', () => {
    beforeEach(fakeAsync(() => {
      createComponent();
      detectChangesAndTick();
    }));

    it('should sort by stock name ascending', () => {
      component.sortTransactions(TransactionSortType.NAME, 'asc' as any);
      expect((component as any).sort$.getValue()).toEqual(['name', 'asc']);
    });

    it('should sort by stock name descending', () => {
      component.sortTransactions(TransactionSortType.NAME, 'dsc' as any);
      expect((component as any).sort$.getValue()).toEqual(['name', 'dsc']);
    });

    it('should sort by date ascending', () => {
      component.sortTransactions(TransactionSortType.DATE, 'asc' as any);
      expect((component as any).sort$.getValue()).toEqual(['date', 'asc']);
    });

    it('should sort by date descending', () => {
      component.sortTransactions(TransactionSortType.DATE, 'dsc' as any);
      expect((component as any).sort$.getValue()).toEqual(['date', 'dsc']);
    });

    it('should hide sort dropdown when sorting', () => {
      const hideMock = jest.fn();
      (component as any).sortDropdown = { hide: hideMock };
      component.sortTransactions(TransactionSortType.NAME, 'asc' as any);
      expect(hideMock).toHaveBeenCalled();
    });

    it('should handle null sortDropdown on sortTransactions', () => {
      (component as any).sortDropdown = undefined;
      expect(() =>
        component.sortTransactions(TransactionSortType.NAME, 'asc' as any),
      ).not.toThrow();
    });

    it('should sync query params on sort', () => {
      component.sortTransactions(TransactionSortType.NAME, 'asc' as any);
      expect(mockRouter.navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({
          queryParams: { sortType: 'name', sortOrder: 'asc' },
        }),
      );
    });
  });

  describe('search', () => {
    it('should filter and sort by search query', fakeAsync(() => {
      stocksSubject.next([mockHolding, mockSellHolding]);
      createComponent();
      detectChangesAndTick();

      component.searchQuery.set('tcs');
      tick(300);
      fixture.detectChanges();

      component.transactions$.subscribe((items) => {
        expect(items.length).toBe(1);
        expect(items[0].stockName).toBe('TCS');
      });
    }));

    it('should show empty state when search does not match', fakeAsync(() => {
      stocksSubject.next([mockHolding, mockSellHolding]);
      createComponent();
      detectChangesAndTick();

      component.searchQuery.set('nonexistent');
      fixture.detectChanges();
      tick(300);
      fixture.detectChanges();

      const statusEl = fixture.nativeElement.querySelector('[role="status"]');
      expect(statusEl.textContent).toContain('No transactions found!');
    }));
  });

  describe('edit drawer', () => {
    beforeEach(fakeAsync(() => {
      createComponent();
      detectChangesAndTick();
    }));

    it('should open edit drawer with correct context', () => {
      const item: TransactionItem = {
        transactionId: 't1',
        holdingId: 'h1',
        stockName: 'Test Stock',
        type: TransactionType.BUY,
        date: 1700000000000,
        quantity: 10,
        price: 2000,
        charges: 50,
      };

      component.openEditDrawer(item);

      expect(component.editDrawerOpen()).toBe(true);
      expect(component.editContext()).toEqual({
        transaction: {
          id: 't1',
          type: TransactionType.BUY,
          date: 1700000000000,
          quantity: 10,
          price: 2000,
          charges: 50,
        },
        holdingId: 'h1',
        holdingName: 'Test Stock',
      });
    });

    it('should close edit drawer on edit saved', () => {
      component.editDrawerOpen.set(true);
      component.editContext.set({
        transaction: {
          id: 't1',
          type: TransactionType.BUY,
          date: 1700000000000,
          quantity: 10,
          price: 2000,
        },
        holdingId: 'h1',
        holdingName: 'Test',
      });

      component.onEditSaved();

      expect(component.editDrawerOpen()).toBe(false);
      expect(component.editContext()).toBeUndefined();
    });

    it('should close edit drawer on edit closed', () => {
      component.editDrawerOpen.set(true);
      component.editContext.set({
        transaction: {
          id: 't1',
          type: TransactionType.BUY,
          date: 1700000000000,
          quantity: 10,
          price: 2000,
        },
        holdingId: 'h1',
        holdingName: 'Test',
      });

      component.onEditClosed();

      expect(component.editDrawerOpen()).toBe(false);
      expect(component.editContext()).toBeUndefined();
    });
  });

  describe('delete confirmation', () => {
    beforeEach(fakeAsync(() => {
      createComponent();
      detectChangesAndTick();
    }));

    it('should open delete confirmation', () => {
      component.openDeleteConfirmation('h1', 't1');
      expect(component.showDeleteModal()).toBe(true);
      expect(component.deleteTarget()).toEqual({
        holdingId: 'h1',
        transactionId: 't1',
      });
    });

    it('should confirm delete', fakeAsync(() => {
      component.openDeleteConfirmation('h1', 't1');
      component.confirmDelete();
      tick();

      expect(mockStorageService.deleteTransaction).toHaveBeenCalledWith(
        'h1',
        't1',
      );
      expect(component.showDeleteModal()).toBe(false);
      expect(component.deleteTarget()).toBeUndefined();
    }));

    it('should cancel delete', () => {
      component.openDeleteConfirmation('h1', 't1');
      component.cancelDelete();
      expect(component.showDeleteModal()).toBe(false);
      expect(component.deleteTarget()).toBeUndefined();
    });

    it('should not call deleteTransaction when deleteTarget is null', fakeAsync(() => {
      component.confirmDelete();
      tick();
      expect(mockStorageService.deleteTransaction).not.toHaveBeenCalled();
    }));
  });

  describe('query param restoration', () => {
    it('should restore sort, filter, and search from query params', fakeAsync(() => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [TransactionsPage, MockTransactionDrawerComponent],
        providers: [
          provideRouter([]),
          provideHttpClient(withXhr()),
          provideHttpClientTesting(),
          { provide: LOGGER, useFactory: loggerStub },
          { provide: StorageService, useFactory: storageServiceStub },
          { provide: MarketService, useFactory: marketServiceStub },
          {
            provide: CorporateActionService,
            useValue: {
              refreshNow: jest.fn().mockResolvedValue(undefined),
              rejectEvent: jest.fn().mockResolvedValue(undefined),
              applyEvent: jest.fn().mockResolvedValue(undefined),
            },
          },
          { provide: Router, useFactory: routerStub },
          {
            provide: ActivatedRoute,
            useValue: {
              snapshot: {
                queryParamMap: {
                  get: jest.fn((key: string) => {
                    if (key === 'sortType') return 'name';
                    if (key === 'sortOrder') return 'asc';
                    if (key === 'filter') return 'buy';
                    if (key === 'search') return 'reliance';
                    return null;
                  }),
                },
              },
            },
          },
        ],
      }).compileComponents();

      createComponent();
      tick();

      expect((component as any).sort$.getValue()).toEqual(['name', 'asc']);
      expect((component as any).filter$.getValue()).toBe('buy');
      expect(component.searchQuery()).toBe('reliance');
    }));

    it('should ignore invalid query param values', fakeAsync(() => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [TransactionsPage, MockTransactionDrawerComponent],
        providers: [
          provideRouter([]),
          provideHttpClient(withXhr()),
          provideHttpClientTesting(),
          { provide: LOGGER, useFactory: loggerStub },
          { provide: StorageService, useFactory: storageServiceStub },
          { provide: MarketService, useFactory: marketServiceStub },
          {
            provide: CorporateActionService,
            useValue: {
              refreshNow: jest.fn().mockResolvedValue(undefined),
              rejectEvent: jest.fn().mockResolvedValue(undefined),
              applyEvent: jest.fn().mockResolvedValue(undefined),
            },
          },
          { provide: Router, useFactory: routerStub },
          {
            provide: ActivatedRoute,
            useValue: {
              snapshot: {
                queryParamMap: {
                  get: jest.fn((key: string) => {
                    if (key === 'sortType') return 'invalid_sort';
                    if (key === 'sortOrder') return 'invalid_order';
                    if (key === 'filter') return 'invalid_filter';
                    return null;
                  }),
                },
              },
            },
          },
        ],
      }).compileComponents();

      createComponent();
      tick();

      expect((component as any).sort$.getValue()).toEqual(['date', 'dsc']);
      expect((component as any).filter$.getValue()).toBe('all');
      expect(component.searchQuery()).toBe('');
    }));
  });

  describe('query param sync', () => {
    beforeEach(fakeAsync(() => {
      createComponent();
      detectChangesAndTick();
    }));

    it('should sync query params on sort', () => {
      component.sortTransactions(TransactionSortType.NAME, 'asc' as any);
      expect(mockRouter.navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({
          queryParams: { sortType: 'name', sortOrder: 'asc' },
        }),
      );
    });

    it('should sync query params on filter', () => {
      component.filterTransactions('buy' as any);
      expect(mockRouter.navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({
          queryParams: { filter: 'buy' },
        }),
      );
    });
  });

  describe('clear filters and sort', () => {
    beforeEach(fakeAsync(() => {
      createComponent();
      detectChangesAndTick();
    }));

    it('should clear filters and sort when non-default', () => {
      component.sortTransactions(TransactionSortType.NAME, 'asc' as any);
      expect(mockRouter.navigate).toHaveBeenCalledTimes(1);

      component.clearFiltersAndSort();
      expect((component as any).sort$.getValue()).toEqual(['date', 'dsc']);
      expect((component as any).filter$.getValue()).toBe('all');
      expect(mockRouter.navigate).toHaveBeenCalledTimes(2);
    });

    it('should not reset anything when already default', () => {
      component.clearFiltersAndSort();
      expect(mockRouter.navigate).not.toHaveBeenCalled();
    });

    it('should hide both dropdowns on clearFiltersAndSort when non-default', () => {
      const hideSort = jest.fn();
      const hideFilter = jest.fn();
      (component as any).sortDropdown = { hide: hideSort };
      (component as any).filterDropdown = { hide: hideFilter };
      component.sortTransactions(TransactionSortType.NAME, 'asc' as any);
      component.clearFiltersAndSort();
      expect(hideSort).toHaveBeenCalledTimes(2);
      expect(hideFilter).toHaveBeenCalledTimes(1);
    });

    it('should handle null dropdowns on clearFiltersAndSort when non-default', () => {
      (component as any).sortDropdown = undefined;
      (component as any).filterDropdown = undefined;
      component.sortTransactions(TransactionSortType.NAME, 'asc' as any);
      expect(() => component.clearFiltersAndSort()).not.toThrow();
    });
  });

  describe('formatDate', () => {
    it('should format date like the IPO tables', () => {
      expect(component.formatDate(Date.UTC(2023, 0, 15, 12))).toBe(
        '15 Jan 2023',
      );
    });

    it('should format single digit day and month without padding', () => {
      expect(component.formatDate(Date.UTC(2023, 2, 5, 12))).toBe('5 Mar 2023');
    });
  });

  describe('transactions$ pipeline', () => {
    it('should map vendor codes for stock navigation', fakeAsync(() => {
      stocksSubject.next([mockHolding, mockSellHolding]);
      createComponent();
      detectChangesAndTick();

      component.transactions$.subscribe((items) => {
        expect(items.length).toBe(2);
        expect(items[0].vendorCode).toBe('RELIANCE');
        expect(items[1].vendorCode).toBe('TCS');
      });
    }));

    it('should filter by buy type', fakeAsync(() => {
      stocksSubject.next([mockHolding, mockSellHolding]);
      createComponent();
      detectChangesAndTick();

      component.filterTransactions('buy' as any);
      tick();
      fixture.detectChanges();

      component.transactions$.subscribe((items) => {
        expect(items.length).toBe(1);
        expect(items[0].stockName).toBe('Reliance Industries');
        expect(items[0].type).toBe(TransactionType.BUY);
      });
    }));

    it('should filter by sell type', fakeAsync(() => {
      stocksSubject.next([mockHolding, mockSellHolding]);
      createComponent();
      detectChangesAndTick();

      component.filterTransactions('sell' as any);
      tick();
      fixture.detectChanges();

      component.transactions$.subscribe((items) => {
        expect(items.length).toBe(1);
        expect(items[0].stockName).toBe('TCS');
        expect(items[0].type).toBe(TransactionType.SELL);
      });
    }));

    it('should sort by stock name ascending', fakeAsync(() => {
      stocksSubject.next([mockHolding, mockSellHolding]);
      createComponent();
      detectChangesAndTick();

      component.sortTransactions(TransactionSortType.NAME, 'asc' as any);
      tick();
      fixture.detectChanges();

      component.transactions$.subscribe((items) => {
        expect(items.length).toBe(2);
        expect(items[0].stockName).toBe('Reliance Industries');
        expect(items[1].stockName).toBe('TCS');
      });
    }));

    it('should sort by stock name descending', fakeAsync(() => {
      stocksSubject.next([mockHolding, mockSellHolding]);
      createComponent();
      detectChangesAndTick();

      component.sortTransactions(TransactionSortType.NAME, 'dsc' as any);
      tick();
      fixture.detectChanges();

      component.transactions$.subscribe((items) => {
        expect(items.length).toBe(2);
        expect(items[0].stockName).toBe('TCS');
        expect(items[1].stockName).toBe('Reliance Industries');
      });
    }));

    it('should sort by date ascending', fakeAsync(() => {
      stocksSubject.next([mockHolding, mockSellHolding]);
      createComponent();
      detectChangesAndTick();

      component.sortTransactions(TransactionSortType.DATE, 'asc' as any);
      tick();
      fixture.detectChanges();

      component.transactions$.subscribe((items) => {
        expect(items.length).toBe(2);
        expect(items[0].stockName).toBe('TCS');
        expect(items[1].stockName).toBe('Reliance Industries');
      });
    }));

    it('should sort by date descending', fakeAsync(() => {
      stocksSubject.next([mockHolding, mockSellHolding]);
      createComponent();
      detectChangesAndTick();

      component.sortTransactions(TransactionSortType.DATE, 'dsc' as any);
      tick();
      fixture.detectChanges();

      component.transactions$.subscribe((items) => {
        expect(items.length).toBe(2);
        expect(items[0].stockName).toBe('Reliance Industries');
        expect(items[1].stockName).toBe('TCS');
      });
    }));

    it('should filter by search query', fakeAsync(() => {
      stocksSubject.next([mockHolding, mockSellHolding]);
      createComponent();
      detectChangesAndTick();

      component.searchQuery.set('reliance');
      tick(300);
      fixture.detectChanges();

      component.transactions$.subscribe((items) => {
        expect(items.length).toBe(1);
        expect(items[0].stockName).toBe('Reliance Industries');
      });
    }));
  });

  describe('edit drawer in template', () => {
    it('should keep drawer hidden when closed', fakeAsync(() => {
      createComponent();
      detectChangesAndTick();

      const drawerPanel = fixture.nativeElement.querySelector(
        '#edit-transaction-drawer',
      ) as HTMLElement;
      expect(drawerPanel).toBeTruthy();
      expect(drawerPanel.getAttribute('aria-hidden')).toBe('true');
      expect(drawerPanel.classList.contains('translate-x-full')).toBe(true);
    }));

    it('should render drawer when open', fakeAsync(() => {
      createComponent();
      detectChangesAndTick();

      component.editDrawerOpen.set(true);
      component.editContext.set({
        transaction: {
          id: 't1',
          type: TransactionType.BUY,
          date: 1700000000000,
          quantity: 10,
          price: 2000,
        },
        holdingId: 'h1',
        holdingName: 'Test',
      });
      fixture.detectChanges();

      const drawer = fixture.nativeElement.querySelector(
        'app-transaction-drawer',
      );
      expect(drawer).toBeTruthy();
    }));
  });

  describe('delete modal', () => {
    it('should show delete modal when showDeleteModal is true', fakeAsync(() => {
      createComponent();
      detectChangesAndTick();

      component.openDeleteConfirmation('h1', 't1');
      fixture.detectChanges();

      const deleteButton = Array.from(
        fixture.nativeElement.querySelectorAll('button'),
      ).find((b: HTMLButtonElement) => b.textContent.includes("Yes, I'm sure"));
      expect(deleteButton).toBeTruthy();

      const cancelButton = Array.from(
        fixture.nativeElement.querySelectorAll('button'),
      ).find((b: HTMLButtonElement) => b.textContent.includes('No, cancel'));
      expect(cancelButton).toBeTruthy();
    }));
  });

  describe('loading spinner', () => {
    it('should show loading spinner when transactions$ has not emitted', fakeAsync(() => {
      const delayedSubject = new BehaviorSubject<Holding[]>([]);
      const delayedStorage = {
        stocks$: delayedSubject,
      } as unknown as jest.Mocked<Partial<StorageService>>;

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [TransactionsPage, MockTransactionDrawerComponent],
        providers: [
          provideRouter([]),
          provideHttpClient(withXhr()),
          provideHttpClientTesting(),
          { provide: LOGGER, useFactory: loggerStub },
          { provide: MarketService, useFactory: marketServiceStub },
          {
            provide: CorporateActionService,
            useValue: {
              refreshNow: jest.fn().mockResolvedValue(undefined),
              rejectEvent: jest.fn().mockResolvedValue(undefined),
              applyEvent: jest.fn().mockResolvedValue(undefined),
            },
          },
          { provide: StorageService, useValue: delayedStorage },
          { provide: Router, useFactory: routerStub },
          {
            provide: ActivatedRoute,
            useValue: {
              snapshot: {
                queryParamMap: { get: jest.fn().mockReturnValue(null) },
              },
            },
          },
        ],
      }).compileComponents();

      createComponent();
      fixture.detectChanges();
      tick();
      fixture.detectChanges();

      const spinner = fixture.nativeElement.querySelector('[role="status"]');
      expect(spinner.textContent).toContain('Loading');
    }));
  });

  describe('edge case coverage', () => {
    beforeEach(fakeAsync(() => {
      createComponent();
      detectChangesAndTick();
    }));

    it('should handle holdings without a transactions array', fakeAsync(() => {
      const noTransactionsHolding: Holding = {
        ...mockHolding,
        transactions: undefined as unknown as Transaction[],
      };
      const received: TransactionItem[][] = [];
      const sub = component.transactions$.subscribe((items) =>
        received.push(items),
      );

      stocksSubject.next([noTransactionsHolding]);
      tick();
      fixture.detectChanges();

      expect(received[received.length - 1]).toEqual([]);
      sub.unsubscribe();
    }));

    it('should default sort to no-op for unknown sort type', fakeAsync(() => {
      stocksSubject.next([mockHolding, mockSellHolding]);
      tick();
      fixture.detectChanges();

      const received: TransactionItem[][] = [];
      const sub = component.transactions$.subscribe((items) =>
        received.push(items),
      );

      component.sortTransactions(
        'unknown' as TransactionSortType,
        'asc' as any,
      );
      tick();
      fixture.detectChanges();

      expect(received[received.length - 1].length).toBe(2);
      sub.unsubscribe();
    }));
  });

  describe('query param sync with search', () => {
    beforeEach(fakeAsync(() => {
      createComponent();
      detectChangesAndTick();
    }));

    it('should include search query param when search is set', () => {
      component.searchQuery.set('reliance');
      component.filterTransactions('buy' as any);

      expect(mockRouter.navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({
          queryParams: { filter: 'buy', search: 'reliance' },
        }),
      );
    });
  });

  describe('corporate action suggestions', () => {
    const dividendEvent: PendingCorporateEvent = {
      key: 'dividend:2026-11-12:19',
      source: 'et',
      section: 'dividend',
      exDate: '2026-11-12',
      dividendPerShare: 19,
      eligibleQuantity: 10,
      status: 'pending',
      firstSeenAt: 0,
    };
    const bonusEvent: PendingCorporateEvent = {
      key: 'bonus:2026-11-20:1:1',
      source: 'et',
      section: 'bonus',
      exDate: '2026-11-20',
      recordDate: '2026-11-20',
      ratioExisting: 1,
      ratioOffered: 1,
      status: 'pending',
      firstSeenAt: 0,
    };
    const rightsEvent: PendingCorporateEvent = {
      key: 'rights:2026-11-27:1:15',
      source: 'et',
      section: 'rights',
      exDate: '2026-11-27',
      recordDate: '2026-11-27',
      ratioExisting: 15,
      ratioOffered: 1,
      faceValueOffered: 10,
      rightsPremium: 1247,
      status: 'pending',
      firstSeenAt: 0,
    };

    beforeEach(fakeAsync(() => {
      createComponent();
      detectChangesAndTick();
    }));

    it('labels every transaction type', () => {
      expect(component.typeLabel(TransactionType.BUY)).toBe('Buy');
      expect(component.typeLabel(TransactionType.DIVIDEND)).toBe('Dividend');
      expect(component.typeLabel(TransactionType.RIGHTS_SELL)).toBe(
        'Rights Sell',
      );
      expect(component.typeLabel(TransactionType.DELISTING_WRITEOFF)).toBe(
        'Delisting Write-off',
      );
      expect(component.rowAccentClass(TransactionType.BUY)).toBe(
        'bg-green-500',
      );
      expect(component.rowAccentClass(TransactionType.SELL)).toBe('bg-red-500');
      expect(component.rowAccentClass(TransactionType.BONUS)).toBe(
        'bg-green-600',
      );
    });

    it('computes eligibility before ex-date for dividends, on record date otherwise', () => {
      expect(component.eligibleQuantityFor(mockHolding, dividendEvent)).toBe(
        10,
      );
      const earlyEvent = { ...dividendEvent, exDate: '2020-01-01' };
      expect(component.eligibleQuantityFor(mockHolding, earlyEvent)).toBe(0);
    });

    it('describes dividend, bonus and rights suggestions in plain words', () => {
      expect(component.describeEvent(mockHolding, dividendEvent)).toContain(
        '₹19 per share',
      );
      expect(component.describeEvent(mockHolding, bonusEvent)).toContain(
        'extra shares',
      );
      expect(component.describeEvent(mockHolding, rightsEvent)).toContain(
        '₹1257',
      );
    });

    it('describes a split suggestion', () => {
      const splitEvent: PendingCorporateEvent = {
        key: 'split:2026-11-25:5',
        source: 'et',
        section: 'split',
        exDate: '2026-11-25',
        recordDate: '2026-11-25',
        oldFaceValue: 10,
        newFaceValue: 2,
        status: 'pending',
        firstSeenAt: 0,
      };
      expect(component.describeEvent(mockHolding, splitEvent)).toContain(
        '1 share becomes 5',
      );
      component.openApply({ holding: mockHolding, event: splitEvent });
      expect(component.applyQuantity()).toBe(0);
    });

    it('applyPending applies a rights subscription', async () => {
      component.openApply({ holding: mockHolding, event: rightsEvent });
      component.applyQuantity.set(10);
      component.applyPrice.set(1257);
      component.applyDate.set(
        component.todayDate.split('-').reverse().join('/'),
      );
      await component.applyPending({
        holding: mockHolding,
        event: rightsEvent,
      });
      expect(component.applyError()).toBe('');
      expect(component.selectedApplyKey()).toBe('');
    });

    it('applyPending applies a bonus', async () => {
      component.openApply({ holding: mockHolding, event: bonusEvent });
      component.applyQuantity.set(10);
      component.applyDate.set('20/11/2026');
      await component.applyPending({
        holding: mockHolding,
        event: bonusEvent,
      });
      expect(component.selectedApplyKey()).toBe('');
    });

    it('openApply prefills dividend form from the event', () => {
      component.openApply({ holding: mockHolding, event: dividendEvent });
      expect(component.applyDate()).toBe('12/11/2026');
      expect(component.applyQuantity()).toBe(10);
      expect(component.applyPrice()).toBe(19);
      expect(component.applyAmount()).toBe(190);
    });

    it('openApply prefills rights subscription with the verified price hint', () => {
      component.openApply({ holding: mockHolding, event: rightsEvent });
      expect(component.applyRightsOutcome()).toBe('subscribe');
      expect(component.applyPrice()).toBe(1257);
      expect(component.applyDate()).toBe(
        component.todayDate.split('-').reverse().join('/'),
      );
    });

    it('applyPending rejects future dates', async () => {
      component.openApply({ holding: mockHolding, event: dividendEvent });
      component.applyDate.set('01/01/2999');
      await component.applyPending({
        holding: mockHolding,
        event: dividendEvent,
      });
      expect(component.applyError()).toContain('future');
    });

    it('applyPending applies a dividend and clears the form', async () => {
      component.openApply({ holding: mockHolding, event: dividendEvent });
      component.applyDate.set('12/11/2026');
      await component.applyPending({
        holding: mockHolding,
        event: dividendEvent,
      });
      expect(component.applyError()).toBe('');
      expect(component.selectedApplyKey()).toBe('');
    });

    it('rights lapse rejects without creating a transaction', async () => {
      component.openApply({ holding: mockHolding, event: rightsEvent });
      component.applyRightsOutcome.set('lapse');
      await component.applyPending({
        holding: mockHolding,
        event: rightsEvent,
      });
      expect(component.selectedApplyKey()).toBe('');
    });

    it('labels merger and default types', () => {
      expect(component.typeLabel(TransactionType.MERGER_IN)).toBe('Merger In');
      expect(component.typeLabel(TransactionType.MERGER_OUT)).toBe(
        'Merger Out',
      );
      expect(component.typeLabel('UNKNOWN' as TransactionType)).toBe('Event');
    });

    it('eligibleQuantityFor falls back to stored quantity without dates', () => {
      const noDate: PendingCorporateEvent = {
        ...dividendEvent,
        exDate: undefined,
        recordDate: undefined,
      };
      expect(component.eligibleQuantityFor(mockHolding, noDate)).toBe(10);
      expect(
        component.eligibleQuantityFor(mockHolding, {
          ...noDate,
          eligibleQuantity: undefined,
        }),
      ).toBe(0);
    });

    it('describeEvent handles rights without a price hint', () => {
      const noHint: PendingCorporateEvent = {
        ...rightsEvent,
        faceValueOffered: undefined,
        rightsPremium: undefined,
      };
      expect(component.describeEvent(mockHolding, noHint)).toContain(
        'rights issue:',
      );
    });

    it('applyPending rejects a bonus with zero shares', async () => {
      component.openApply({ holding: mockHolding, event: bonusEvent });
      component.applyQuantity.set(0);
      component.applyDate.set('20/11/2026');
      await component.applyPending({
        holding: mockHolding,
        event: bonusEvent,
      });
      expect(component.applyError()).toContain('invalid');
    });

    it('labels all remaining transaction types', () => {
      const labels: [TransactionType, string][] = [
        [TransactionType.SELL, 'Sell'],
        [TransactionType.BONUS, 'Bonus'],
        [TransactionType.SPLIT, 'Split'],
        [TransactionType.RIGHTS_SUBSCRIBE, 'Rights Subscribe'],
        [TransactionType.BUYBACK, 'Buyback'],
        [TransactionType.DELISTING_EXIT, 'Delisting Exit'],
      ];
      for (const [type, label] of labels) {
        expect(component.typeLabel(type)).toBe(label);
      }
    });

    it('pendingEvents$ only emits pending and upcoming suggestions', () => {
      const withPending = {
        ...mockHolding,
        pendingCorporateEvents: [
          dividendEvent,
          { ...bonusEvent, key: 'b-applied', status: 'applied' as const },
          { ...rightsEvent, key: 'r-rejected', status: 'rejected' as const },
          { ...bonusEvent, key: 'b-upcoming', status: 'upcoming' as const },
        ],
      };
      stocksSubject.next([withPending]);
      component.pendingEvents$.subscribe((items) => {
        expect(items.map((i) => i.event.key)).toEqual([
          'dividend:2026-11-12:19',
          'b-upcoming',
        ]);
      });
    });

    it('filters dividend transactions with the DIVIDEND filter', fakeAsync(() => {
      const dividendHolding = {
        ...mockHolding,
        transactions: [
          ...mockHolding.transactions,
          {
            id: 'd1',
            type: TransactionType.DIVIDEND,
            date: 1730000000000,
            quantity: 10,
            price: 19,
            amount: 190,
          },
        ],
      };
      stocksSubject.next([dividendHolding]);
      tick();
      component.filterTransactions(component.TransactionsFilter.DIVIDEND);
      tick();
      component.transactions$.subscribe((items) => {
        expect(items).toHaveLength(1);
        expect(items[0].type).toBe(TransactionType.DIVIDEND);
      });
    }));

    it('describeEvent returns empty for an unknown section', () => {
      expect(
        component.describeEvent(mockHolding, {
          ...dividendEvent,
          section: 'unknown' as never,
        }),
      ).toBe('');
    });

    it('applyPending rejects when the epoch itself is in the future', async () => {
      (component as any).todayDate = '2999-01-01';
      component.openApply({ holding: mockHolding, event: dividendEvent });
      component.applyDate.set('01/01/2999');
      await component.applyPending({
        holding: mockHolding,
        event: dividendEvent,
      });
      expect(component.applyError()).toBe('Date is in future!');
    });

    it('applyPending rejects a dividend with zero amount', async () => {
      component.openApply({ holding: mockHolding, event: dividendEvent });
      component.applyAmount.set(0);
      component.applyPrice.set(0);
      component.applyDate.set('12/11/2026');
      await component.applyPending({
        holding: mockHolding,
        event: dividendEvent,
      });
      expect(component.applyError()).toContain('invalid');
    });

    it('rejectPending is a no-op without a holding id', async () => {
      await component.rejectPending({
        holding: { ...mockHolding, id: undefined },
        event: dividendEvent,
      });
      expect(component.selectedApplyKey()).toBe('');
    });

    it('describeEvent tolerates missing dividend and split fields', () => {
      expect(
        component.describeEvent(mockHolding, {
          ...dividendEvent,
          dividendPerShare: undefined,
          exDate: undefined,
        }),
      ).toContain('₹0 per share');
      expect(
        component.describeEvent(mockHolding, {
          key: 'split:x:1',
          source: 'et',
          section: 'split',
          status: 'pending',
          firstSeenAt: 0,
        }),
      ).toContain('--');
    });

    it('openApply prefills bonus shares from entitlement', () => {
      component.openApply({ holding: mockHolding, event: bonusEvent });
      expect(component.applyQuantity()).toBe(10);
      expect(component.applyDate()).toBe('20/11/2026');
    });

    it('applyPending applies a rights sale', async () => {
      component.openApply({ holding: mockHolding, event: rightsEvent });
      component.applyRightsOutcome.set('sell');
      component.applyQuantity.set(10);
      component.applyAmount.set(195);
      component.applyDate.set(
        component.todayDate.split('-').reverse().join('/'),
      );
      await component.applyPending({
        holding: mockHolding,
        event: rightsEvent,
      });
      expect(component.applyError()).toBe('');
      expect(component.selectedApplyKey()).toBe('');
    });

    it('accordion helpers page through pending suggestions', () => {
      const items = [
        { holding: mockHolding, event: dividendEvent },
        { holding: mockHolding, event: bonusEvent },
        { holding: mockHolding, event: rightsEvent },
      ];
      expect(component.pendingCount(items)).toBe(3);
      expect(component.suggestionIndexLabel(items)).toBe('1 of 3');
      component.nextPendingItem(items);
      expect(component.suggestionIndexLabel(items)).toBe('2 of 3');
      component.nextPendingItem(items);
      component.nextPendingItem(items);
      expect(component.suggestionIndexLabel(items)).toBe('3 of 3');
      component.prevPendingItem(items);
      expect(component.currentPendingItem(items)?.event).toBe(bonusEvent);
      component.toggleSuggestionsExpanded();
      expect(component.showSuggestions()).toBe(true);
      expect(component.eventTitle(mockHolding, bonusEvent)).toContain(
        'Bonus shares',
      );
      expect(component.upcomingItems(items)).toHaveLength(0);
    });

    it('typesForFilter maps every filter', () => {
      const f = component.TransactionsFilter;
      expect(component.typesForFilter(f.BUY)).toEqual([TransactionType.BUY]);
      expect(component.typesForFilter(f.RIGHTS)).toEqual([
        TransactionType.RIGHTS_SUBSCRIBE,
        TransactionType.RIGHTS_SELL,
      ]);
      expect(component.typesForFilter(f.MERGER)).toEqual([
        TransactionType.MERGER_IN,
        TransactionType.MERGER_OUT,
      ]);
      expect(component.typesForFilter(f.SELL)).toEqual([TransactionType.SELL]);
      expect(component.typesForFilter(f.DIVIDEND)).toEqual([
        TransactionType.DIVIDEND,
      ]);
      expect(component.typesForFilter(f.BONUS)).toEqual([
        TransactionType.BONUS,
      ]);
      expect(component.typesForFilter(f.SPLIT)).toEqual([
        TransactionType.SPLIT,
      ]);
      expect(component.typesForFilter(f.BUYBACK)).toEqual([
        TransactionType.BUYBACK,
      ]);
      expect(component.typesForFilter(f.DELISTING)).toEqual([
        TransactionType.DELISTING_EXIT,
        TransactionType.DELISTING_WRITEOFF,
      ]);
      expect(component.typesForFilter(f.ALL)).toBeUndefined();
    });

    it('assigns a distinct accent colour per event type', () => {
      expect(component.rowAccentClass(TransactionType.DIVIDEND)).toBe(
        'bg-blue-600',
      );
      expect(component.rowAccentClass(TransactionType.SPLIT)).toBe(
        'bg-yellow-500',
      );
      expect(component.rowAccentClass(TransactionType.RIGHTS_SUBSCRIBE)).toBe(
        'bg-purple-600',
      );
      expect(component.rowAccentClass(TransactionType.RIGHTS_SELL)).toBe(
        'bg-purple-600',
      );
      expect(component.rowAccentClass(TransactionType.BUYBACK)).toBe(
        'bg-red-600',
      );
      expect(component.rowAccentClass(TransactionType.MERGER_IN)).toBe(
        'bg-cyan-500',
      );
      expect(component.rowAccentClass(TransactionType.MERGER_OUT)).toBe(
        'bg-cyan-500',
      );
      expect(component.rowAccentClass(TransactionType.DELISTING_EXIT)).toBe(
        'bg-gray-600',
      );
      expect(component.rowAccentClass(TransactionType.DELISTING_WRITEOFF)).toBe(
        'bg-gray-600',
      );
      expect(component.rowAccentClass('UNKNOWN' as TransactionType)).toBe(
        'bg-primary-500',
      );
    });

    it('accordion helpers handle empty and unknown-section items', () => {
      expect(component.currentPendingItem([])).toBeUndefined();
      expect(component.suggestionIndexLabel([])).toBe('0 of 0');
      expect(
        component.eventTitle(mockHolding, {
          ...dividendEvent,
          section: 'unknown' as never,
        }),
      ).toBe(mockHolding.name);
    });

    it('titles every event section', () => {
      expect(component.eventTitle(mockHolding, dividendEvent)).toContain(
        'Dividend',
      );
      expect(
        component.eventTitle(mockHolding, {
          ...bonusEvent,
          section: 'split',
        }),
      ).toContain('Share split');
      expect(
        component.eventTitle(mockHolding, {
          ...rightsEvent,
          section: 'rights',
        }),
      ).toContain('Rights issue');
    });

    it('initialises the apply datepicker when the form opens', fakeAsync(() => {
      stocksSubject.next([
        {
          ...mockHolding,
          pendingCorporateEvents: [dividendEvent],
        },
      ]);
      tick();
      fixture.detectChanges();
      component.showSuggestions.set(true);
      component.openApply({ holding: mockHolding, event: dividendEvent });
      fixture.detectChanges();
      tick();
      fixture.detectChanges();
      tick();
      expect((component as any).applyDatepicker).toBeTruthy();
      expect(component.applyDate()).toBe('12/11/2026');
    }));

    it('apply datepicker init tolerates a missing input', fakeAsync(() => {
      component.openApply({ holding: mockHolding, event: dividendEvent });
      tick();
      expect((component as any).applyDatepicker).toBeUndefined();
    }));

    it('reinitialises the apply datepicker for a second item', fakeAsync(() => {
      stocksSubject.next([
        {
          ...mockHolding,
          pendingCorporateEvents: [dividendEvent, bonusEvent],
        },
      ]);
      tick();
      fixture.detectChanges();
      component.showSuggestions.set(true);
      component.openApply({ holding: mockHolding, event: dividendEvent });
      fixture.detectChanges();
      tick();
      const first = (component as any).applyDatepicker;
      expect(first).toBeTruthy();
      component.openApply({ holding: mockHolding, event: bonusEvent });
      fixture.detectChanges();
      tick();
      expect((component as any).applyDatepicker).toBeTruthy();
    }));

    it('apply datepicker init tolerates an invalid current date', fakeAsync(() => {
      stocksSubject.next([
        {
          ...mockHolding,
          pendingCorporateEvents: [dividendEvent],
        },
      ]);
      tick();
      fixture.detectChanges();
      component.showSuggestions.set(true);
      component.openApply({ holding: mockHolding, event: dividendEvent });
      fixture.detectChanges();
      tick();
      component.applyDate.set('garbage');
      (component as any).initApplyDatepicker();
      expect((component as any).applyDatepicker).toBeTruthy();
    }));

    it('checkCorporateActions toggles its busy flag', async () => {
      await component.checkCorporateActions();
      expect(component.checkingCorporateActions()).toBe(false);
    });
  });

  describe('formatDate edge cases', () => {
    beforeEach(fakeAsync(() => {
      createComponent();
      detectChangesAndTick();
    }));

    it('should return empty string for a falsy epoch', () => {
      expect(component.formatDate(0)).toBe('');
    });
  });
});
