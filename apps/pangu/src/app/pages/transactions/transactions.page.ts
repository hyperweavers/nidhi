import { ScrollingModule } from '@angular/cdk/scrolling';
import { CommonModule } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Dropdown } from 'flowbite';
import {
  BehaviorSubject,
  combineLatest,
  debounceTime,
  distinctUntilChanged,
  from,
  map,
  Observable,
  share,
} from 'rxjs';

import { MergerWizardComponent } from '../../components/merger-wizard/merger-wizard.component';
import { StockIconComponent } from '../../components/stock-icon/stock-icon.component';
import { TransactionDrawerComponent } from '../../components/transaction-drawer/transaction-drawer.component';
import { Constants } from '../../constants';
import { Flowbite } from '../../decorators/flowbite.decorator';
import { PendingCorporateEvent } from '../../models/corporate-action';
import {
  Holding,
  TransactionEditContext,
  TransactionType,
} from '../../models/portfolio';
import { ValueOrPlaceholderPipe } from '../../pipes/value-or-placeholder.pipe';
import { CorporateActionService } from '../../services/core/corporate-action.service';
import { StorageService } from '../../services/core/storage.service';
import {
  buildAppliedTransaction,
  ddMmYyyyToEpoch,
  expectedBonusShares,
  expectedDividendAmount,
  isoToDdMmYyyy,
  istMidnightEpoch,
  rightsEntitlementShares,
  rightsIssuePriceHint,
  todayIstDateString,
} from '../../utils/corporate-action.utils';
import { calculateHoldingStateAtDate } from '../../utils/transaction.utils';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare const Datepicker: any;

export interface TransactionItem {
  transactionId: string;
  holdingId: string;
  vendorCode?: string;
  stockName: string;
  type: TransactionType;
  date: number;
  quantity: number;
  price: number;
  charges?: number;
  amount?: number;
  eligibleQuantity?: number;
  ratioFrom?: number;
  ratioTo?: number;
  recordDate?: number;
  exDate?: number;
  announcedPerShare?: number;
  source?: 'manual' | 'et' | 'mc';
  sourceEventId?: string;
  groupId?: string;
  carriedInvestment?: number;
  note?: string;
}

export interface PendingEventItem {
  holding: Holding;
  event: PendingCorporateEvent;
}

enum TransactionFilter {
  ALL = 'all',
  BUY = 'buy',
  SELL = 'sell',
  DIVIDEND = 'dividend',
  BONUS = 'bonus',
  SPLIT = 'split',
  RIGHTS = 'rights',
  BUYBACK = 'buyback',
  MERGER = 'merger',
  DELISTING = 'delisting',
}

export enum TransactionSortType {
  NAME = 'name',
  DATE = 'date',
}

enum TransactionSortOrder {
  ASC = 'asc',
  DSC = 'dsc',
}

@Flowbite()
@Component({
  selector: 'app-transactions',
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    ScrollingModule,
    ValueOrPlaceholderPipe,
    TransactionDrawerComponent,
    MergerWizardComponent,
    StockIconComponent,
  ],
  templateUrl: './transactions.page.html',
  styleUrl: './transactions.page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionsPage implements AfterViewInit {
  private readonly storageService = inject(StorageService);
  private readonly corporateActionService = inject(CorporateActionService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  private readonly searchQuery$: Observable<string>;
  private readonly filter$ = new BehaviorSubject<TransactionFilter>(
    TransactionFilter.ALL,
  );
  private readonly sort$ = new BehaviorSubject<
    [TransactionSortType, TransactionSortOrder]
  >([TransactionSortType.DATE, TransactionSortOrder.DSC]);

  public readonly TransactionsFilter = TransactionFilter;
  public readonly TransactionSortType = TransactionSortType;
  public readonly TransactionSortOrder = TransactionSortOrder;
  public readonly TransactionType = TransactionType;
  public readonly Routes = Constants.routes;

  public readonly searchQuery = signal('');

  public transactions$: Observable<TransactionItem[]>;
  public pendingEvents$: Observable<PendingEventItem[]>;

  public readonly showMergerWizard = signal(false);
  public readonly showSuggestions = signal(false);
  public readonly suggestionIndex = signal(0);
  public readonly checkingCorporateActions = signal(false);
  public readonly selectedApplyKey = signal('');
  public readonly applyDate = signal('');
  public readonly applyQuantity = signal(0);
  public readonly applyPrice = signal(0);
  public readonly applyAmount = signal(0);
  public readonly applyRightsOutcome = signal<'subscribe' | 'sell' | 'lapse'>(
    'subscribe',
  );
  public readonly applyError = signal('');
  public readonly todayDate = todayIstDateString();

  private readonly applyDateInputRef = viewChild<ElementRef>('applyDateInput');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private applyDatepicker?: any;

  public readonly editDrawerOpen = signal(false);
  public readonly editContext = signal<TransactionEditContext | undefined>(
    undefined,
  );

  public readonly showDeleteModal = signal(false);
  public readonly deleteTarget = signal<
    { holdingId: string; transactionId: string } | undefined
  >(undefined);

  private sortDropdown?: Dropdown;
  private filterDropdown?: Dropdown;

  constructor() {
    effect(() => {
      if (this.selectedApplyKey()) {
        setTimeout(() => this.initApplyDatepicker(), 0);
      }
    });

    this.searchQuery$ = toObservable(this.searchQuery).pipe(
      debounceTime(200),
      distinctUntilChanged(),
    );

    // Flatten all holdings' transactions into a flat list
    const allTransactions$ = from(this.storageService.stocks$).pipe(
      map((holdings: Holding[]) =>
        holdings.flatMap((holding) =>
          (holding.transactions || []).map((t) => ({
            transactionId: t.id,
            holdingId: holding.id ?? '',
            vendorCode: holding.vendorCode?.etm?.primary ?? '',
            stockName: holding.name,
            type: t.type,
            date: t.date,
            quantity: t.quantity,
            price: t.price,
            charges: t.charges,
            amount: t.amount,
            eligibleQuantity: t.eligibleQuantity,
            ratioFrom: t.ratioFrom,
            ratioTo: t.ratioTo,
            recordDate: t.recordDate,
            exDate: t.exDate,
            announcedPerShare: t.announcedPerShare,
            source: t.source,
            sourceEventId: t.sourceEventId,
            groupId: t.groupId,
            carriedInvestment: t.carriedInvestment,
            note: t.note,
          })),
        ),
      ),
    );

    this.transactions$ = combineLatest([
      allTransactions$,
      this.filter$,
      this.sort$,
      this.searchQuery$,
    ]).pipe(
      map(([items, filter, [sortType, sortOrder], query]) =>
        items
          .filter((item) => {
            const types = this.typesForFilter(filter);
            return !types || types.includes(item.type);
          })
          .filter((item) =>
            item.stockName.toLowerCase().includes(query.toLowerCase()),
          )
          .sort((a, b) => {
            switch (sortType) {
              case TransactionSortType.NAME:
                return sortOrder === TransactionSortOrder.ASC
                  ? a.stockName.localeCompare(b.stockName)
                  : b.stockName.localeCompare(a.stockName);

              case TransactionSortType.DATE:
                return sortOrder === TransactionSortOrder.ASC
                  ? a.date - b.date
                  : b.date - a.date;

              default:
                return 0;
            }
          }),
      ),
      share(),
    );

    this.pendingEvents$ = from(this.storageService.stocks$).pipe(
      map((holdings: Holding[]) =>
        holdings.flatMap((holding) =>
          (holding.pendingCorporateEvents ?? [])
            .filter(
              (event) =>
                event.status === 'pending' || event.status === 'upcoming',
            )
            .map((event) => ({ holding, event })),
        ),
      ),
      share(),
    );

    this.restoreFromQueryParams();
  }

  public typesForFilter(
    filter: TransactionFilter,
  ): TransactionType[] | undefined {
    switch (filter) {
      case TransactionFilter.BUY:
        return [TransactionType.BUY];
      case TransactionFilter.SELL:
        return [TransactionType.SELL];
      case TransactionFilter.DIVIDEND:
        return [TransactionType.DIVIDEND];
      case TransactionFilter.BONUS:
        return [TransactionType.BONUS];
      case TransactionFilter.SPLIT:
        return [TransactionType.SPLIT];
      case TransactionFilter.RIGHTS:
        return [TransactionType.RIGHTS_SUBSCRIBE, TransactionType.RIGHTS_SELL];
      case TransactionFilter.BUYBACK:
        return [TransactionType.BUYBACK];
      case TransactionFilter.MERGER:
        return [TransactionType.MERGER_IN, TransactionType.MERGER_OUT];
      case TransactionFilter.DELISTING:
        return [
          TransactionType.DELISTING_EXIT,
          TransactionType.DELISTING_WRITEOFF,
        ];
      default:
        return undefined;
    }
  }

  public toggleSuggestionsExpanded(): void {
    this.showSuggestions.update((v) => !v);
  }

  public pendingCount(items: PendingEventItem[]): number {
    return items.filter((i) => i.event.status === 'pending').length;
  }

  public upcomingItems(items: PendingEventItem[]): PendingEventItem[] {
    return items.filter((i) => i.event.status === 'upcoming');
  }

  public currentPendingItem(
    items: PendingEventItem[],
  ): PendingEventItem | undefined {
    const pending = items.filter((i) => i.event.status === 'pending');
    if (!pending.length) return undefined;
    const index = Math.min(this.suggestionIndex(), pending.length - 1);

    return pending[index];
  }

  public suggestionIndexLabel(items: PendingEventItem[]): string {
    const count = this.pendingCount(items);
    if (!count) return '0 of 0';

    return `${Math.min(this.suggestionIndex(), count - 1) + 1} of ${count}`;
  }

  public prevPendingItem(items: PendingEventItem[]): void {
    this.suggestionIndex.update((i) => Math.max(0, i - 1));
    void items;
  }

  public nextPendingItem(items: PendingEventItem[]): void {
    const count = this.pendingCount(items);
    this.suggestionIndex.update((i) => Math.min(count - 1, i + 1));
  }

  public eventTitle(holding: Holding, event: PendingCorporateEvent): string {
    switch (event.section) {
      case 'dividend':
        return `Dividend — ${holding.name}`;
      case 'bonus':
        return `Bonus shares — ${holding.name}`;
      case 'split':
        return `Share split — ${holding.name}`;
      case 'rights':
        return `Rights issue — ${holding.name}`;
      default:
        return holding.name;
    }
  }

  private initApplyDatepicker(): void {
    const input = this.applyDateInputRef()?.nativeElement;
    if (!input) return;

    this.applyDatepicker?.destroy?.();
    this.applyDatepicker = new Datepicker(input, {
      autohide: true,
      format: 'dd/mm/yyyy',
      todayBtn: true,
      clearBtn: true,
      todayBtnMode: 1,
      todayHighlight: true,
      maxDate: Date.now(),
    });
    input.addEventListener(
      'changeDate',
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (e: any) => {
        this.applyDate.set(e.target.value);
      },
    );
    const dateValue = this.applyDate().trim();
    const epoch = ddMmYyyyToEpoch(dateValue);
    if (!Number.isNaN(epoch)) {
      const [day, month, year] = dateValue.split('/').map(Number);
      this.applyDatepicker?.setDate(new Date(year, month - 1, day), {
        clear: true,
      });
    }
  }

  public async checkCorporateActions(): Promise<void> {
    this.checkingCorporateActions.set(true);
    try {
      await this.corporateActionService.refreshNow();
    } finally {
      this.checkingCorporateActions.set(false);
    }
  }

  public typeLabel(type: TransactionType): string {
    switch (type) {
      case TransactionType.BUY:
        return 'Buy';
      case TransactionType.SELL:
        return 'Sell';
      case TransactionType.DIVIDEND:
        return 'Dividend';
      case TransactionType.BONUS:
        return 'Bonus';
      case TransactionType.SPLIT:
        return 'Split';
      case TransactionType.RIGHTS_SUBSCRIBE:
        return 'Rights Subscribe';
      case TransactionType.RIGHTS_SELL:
        return 'Rights Sell';
      case TransactionType.BUYBACK:
        return 'Buyback';
      case TransactionType.DELISTING_EXIT:
        return 'Delisting Exit';
      case TransactionType.DELISTING_WRITEOFF:
        return 'Delisting Write-off';
      case TransactionType.MERGER_IN:
        return 'Merger In';
      case TransactionType.MERGER_OUT:
        return 'Merger Out';
      default:
        return 'Event';
    }
  }

  public rowAccentClass(type: TransactionType): string {
    switch (type) {
      case TransactionType.BUY:
        return 'bg-green-500';
      case TransactionType.SELL:
        return 'bg-red-500';
      case TransactionType.DIVIDEND:
        return 'bg-blue-600';
      case TransactionType.BONUS:
        return 'bg-green-600';
      case TransactionType.SPLIT:
        return 'bg-yellow-500';
      case TransactionType.RIGHTS_SUBSCRIBE:
        return 'bg-purple-600';
      case TransactionType.RIGHTS_SELL:
        return 'bg-purple-600';
      case TransactionType.BUYBACK:
        return 'bg-red-600';
      case TransactionType.MERGER_IN:
      case TransactionType.MERGER_OUT:
        return 'bg-cyan-500';
      case TransactionType.DELISTING_EXIT:
        return 'bg-gray-600';
      case TransactionType.DELISTING_WRITEOFF:
        return 'bg-gray-600';
      default:
        return 'bg-primary-500';
    }
  }

  public eligibleQuantityFor(
    holding: Holding,
    event: PendingCorporateEvent,
  ): number {
    const dateKey = event.exDate ?? event.recordDate;
    if (!dateKey) return event.eligibleQuantity ?? 0;
    const epoch = istMidnightEpoch(dateKey);
    const atEpoch = event.section === 'dividend' ? epoch - 1 : epoch;

    return calculateHoldingStateAtDate(holding.transactions, atEpoch).quantity;
  }

  public describeEvent(holding: Holding, event: PendingCorporateEvent): string {
    const eligible = this.eligibleQuantityFor(holding, event);
    switch (event.section) {
      case 'dividend':
        return `${holding.name} paid ₹${event.dividendPerShare ?? 0} per share (ex-date ${event.exDate ?? '--'}). You held ${eligible} shares on that date, so about ₹${expectedDividendAmount(event, eligible)} is expected. Enter the amount you actually received and the date it arrived.`;
      case 'bonus':
        return `${holding.name} gave free shares: ${event.ratioOffered ?? 0} free share for every ${event.ratioExisting ?? 0} held (record date ${event.recordDate ?? event.exDate ?? '--'}). You held ${eligible} shares then, so expect about ${expectedBonusShares(event, eligible)} extra shares credited. Enter the shares actually credited.`;
      case 'split':
        return `${holding.name} split its shares: 1 share becomes ${event.oldFaceValue && event.newFaceValue ? event.oldFaceValue / event.newFaceValue : '--'} shares (ex-date ${event.exDate ?? '--'}). You held ${eligible} shares, which become ${eligible * ((event.oldFaceValue ?? 0) / (event.newFaceValue || 1))}. No payment is needed — just confirm this happened.`;
      case 'rights': {
        const hint = rightsIssuePriceHint(event);
        return `${holding.name} rights issue: you can buy ${event.ratioOffered ?? 0} new share(s) for every ${event.ratioExisting ?? 0} held (record date ${event.recordDate ?? event.exDate ?? '--'}). You held ${eligible} shares then, giving you the right to buy ${rightsEntitlementShares(event, eligible)} shares${hint ? ` at about ₹${hint} each` : ''}. Choose below: subscribe and pay, sell the right for cash, or let it expire.`;
      }
      default:
        return '';
    }
  }

  public openApply(item: PendingEventItem): void {
    const { holding, event } = item;
    const eligible = this.eligibleQuantityFor(holding, event);
    this.selectedApplyKey.set(`${holding.id}|${event.key}`);
    this.applyError.set('');
    this.applyRightsOutcome.set('subscribe');
    this.applyDate.set(
      isoToDdMmYyyy(
        event.exDate && event.exDate <= this.todayDate
          ? event.exDate
          : this.todayDate,
      ),
    );

    switch (event.section) {
      case 'dividend':
        this.applyQuantity.set(eligible);
        this.applyPrice.set(event.dividendPerShare || 0);
        this.applyAmount.set(expectedDividendAmount(event, eligible));
        break;
      case 'bonus':
        this.applyQuantity.set(expectedBonusShares(event, eligible));
        this.applyPrice.set(0);
        this.applyAmount.set(0);
        break;
      case 'split':
        this.applyQuantity.set(0);
        this.applyPrice.set(0);
        this.applyAmount.set(0);
        break;
      case 'rights':
        this.applyQuantity.set(rightsEntitlementShares(event, eligible));
        this.applyPrice.set(rightsIssuePriceHint(event) || 0);
        this.applyAmount.set(0);
        this.applyDate.set(isoToDdMmYyyy(this.todayDate));
        break;
    }
  }

  public closeApply(): void {
    this.selectedApplyKey.set('');
    this.applyError.set('');
  }

  public async applyPending(item: PendingEventItem): Promise<void> {
    const { holding, event } = item;
    if (!holding.id) return;

    const date = this.applyDate() ? ddMmYyyyToEpoch(this.applyDate()) : NaN;
    if (!this.applyDate() || Number.isNaN(date)) {
      this.applyError.set('Date is in future or invalid!');
      return;
    }
    if (date > Date.now()) {
      this.applyError.set('Date is in future!');
      return;
    }

    if (event.section === 'rights' && this.applyRightsOutcome() === 'lapse') {
      await this.corporateActionService.rejectEvent(holding.id, event.key);
      this.closeApply();
      return;
    }

    const eligible = this.eligibleQuantityFor(holding, event);
    const transaction = buildAppliedTransaction(event, {
      date,
      quantity: this.applyQuantity(),
      price: this.applyPrice(),
      amount: this.applyAmount() > 0 ? this.applyAmount() : undefined,
      eligibleQuantity: eligible,
      transactionType:
        event.section === 'rights'
          ? this.applyRightsOutcome() === 'sell'
            ? TransactionType.RIGHTS_SELL
            : TransactionType.RIGHTS_SUBSCRIBE
          : undefined,
    });

    const invalid =
      (event.section === 'dividend' &&
        !(transaction.amount && transaction.amount > 0)) ||
      (event.section === 'bonus' && transaction.quantity <= 0) ||
      (event.section === 'rights' &&
        transaction.quantity <= 0 &&
        !(transaction.amount && transaction.amount > 0));
    if (invalid) {
      this.applyError.set('One or more field(s) containing invalid value(s)!');
      return;
    }

    await this.corporateActionService.applyEvent(
      holding.id,
      event.key,
      transaction,
    );
    this.closeApply();
  }

  public async rejectPending(item: PendingEventItem): Promise<void> {
    if (!item.holding.id) return;
    await this.corporateActionService.rejectEvent(
      item.holding.id,
      item.event.key,
    );
    this.closeApply();
  }

  public ngAfterViewInit(): void {
    setTimeout(
      () =>
        (this.sortDropdown = (
          window as unknown as {
            FlowbiteInstances: {
              getInstance: (type: string, id: string) => Dropdown;
            };
          }
        ).FlowbiteInstances.getInstance(
          'Dropdown',
          'transactionsSortDropdown',
        )),
      200,
    );

    setTimeout(
      () =>
        (this.filterDropdown = (
          window as unknown as {
            FlowbiteInstances: {
              getInstance: (type: string, id: string) => Dropdown;
            };
          }
        ).FlowbiteInstances.getInstance(
          'Dropdown',
          'transactionsFilterDropdown',
        )),
      200,
    );
  }

  public filterTransactions(filter: TransactionFilter): void {
    this.filter$.next(filter);
    this.syncQueryParams();
    this.filterDropdown?.hide();
  }

  public clearFilter(): void {
    this.filter$.next(TransactionFilter.ALL);
    this.syncQueryParams();
    this.filterDropdown?.hide();
  }

  public sortTransactions(
    type: TransactionSortType,
    order: TransactionSortOrder,
  ): void {
    this.sort$.next([type, order]);
    this.syncQueryParams();
    this.sortDropdown?.hide();
  }

  public clearFiltersAndSort(): void {
    const [sortType, sortOrder] = this.sort$.getValue();
    const filter = this.filter$.getValue();

    if (
      sortType !== TransactionSortType.DATE ||
      sortOrder !== TransactionSortOrder.DSC ||
      filter !== TransactionFilter.ALL ||
      this.searchQuery()
    ) {
      this.filter$.next(TransactionFilter.ALL);
      this.sort$.next([TransactionSortType.DATE, TransactionSortOrder.DSC]);
      this.searchQuery.set('');

      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: {},
        replaceUrl: true,
      });

      this.sortDropdown?.hide();
      this.filterDropdown?.hide();
    }
  }

  public openEditDrawer(item: TransactionItem): void {
    this.editContext.set({
      transaction: {
        id: item.transactionId,
        type: item.type,
        date: item.date,
        quantity: item.quantity,
        price: item.price,
        charges: item.charges,
        amount: item.amount,
        eligibleQuantity: item.eligibleQuantity,
        ratioFrom: item.ratioFrom,
        ratioTo: item.ratioTo,
        recordDate: item.recordDate,
        exDate: item.exDate,
        announcedPerShare: item.announcedPerShare,
        source: item.source,
        sourceEventId: item.sourceEventId,
        groupId: item.groupId,
        carriedInvestment: item.carriedInvestment,
        note: item.note,
      },
      holdingId: item.holdingId,
      holdingName: item.stockName,
    });
    this.editDrawerOpen.set(true);
  }

  public onEditSaved(): void {
    this.editDrawerOpen.set(false);
    this.editContext.set(undefined);
  }

  public onEditClosed(): void {
    this.editDrawerOpen.set(false);
    this.editContext.set(undefined);
  }

  public openDeleteConfirmation(
    holdingId: string,
    transactionId: string,
  ): void {
    this.deleteTarget.set({ holdingId, transactionId });
    this.showDeleteModal.set(true);
  }

  public async confirmDelete(): Promise<void> {
    const target = this.deleteTarget();

    if (target) {
      await this.storageService.deleteTransaction(
        target.holdingId,
        target.transactionId,
      );

      this.cancelDelete();
    }
  }

  public cancelDelete(): void {
    this.showDeleteModal.set(false);
    this.deleteTarget.set(undefined);
  }

  public formatDate(epoch: number): string {
    if (!epoch) return '';
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).formatToParts(new Date(epoch));
    const get = (type: string): string =>
      parts.find((p) => p.type === type)?.value || '';
    return `${get('day')} ${get('month')} ${get('year')}`;
  }

  private restoreFromQueryParams(): void {
    const params = this.route.snapshot.queryParamMap;
    const sortType = params.get('sortType') as TransactionSortType | null;
    const sortOrder = params.get('sortOrder') as TransactionSortOrder | null;

    if (
      sortType &&
      sortOrder &&
      Object.values(TransactionSortType).includes(sortType) &&
      Object.values(TransactionSortOrder).includes(sortOrder)
    ) {
      this.sort$.next([sortType, sortOrder]);
    }

    const filter = params.get('filter') as TransactionFilter | null;

    if (filter && Object.values(TransactionFilter).includes(filter)) {
      this.filter$.next(filter);
    }

    const search = params.get('search');

    if (search) {
      this.searchQuery.set(search);
    }
  }

  private syncQueryParams(): void {
    const [sortType, sortOrder] = this.sort$.getValue();
    const filter = this.filter$.getValue();
    const search = this.searchQuery();
    const queryParams: Record<string, string> = {};

    if (
      sortType !== TransactionSortType.DATE ||
      sortOrder !== TransactionSortOrder.DSC
    ) {
      queryParams['sortType'] = sortType;
      queryParams['sortOrder'] = sortOrder;
    }

    if (filter !== TransactionFilter.ALL) {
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
}
