import { CommonModule } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  Observable,
  debounceTime,
  distinctUntilChanged,
  filter,
  iif,
  map,
  of,
  share,
  switchMap,
  take,
  tap,
} from 'rxjs';
import { v4 as uuid } from 'uuid';

import { StockSearchComponent } from '../../components/stock-search/stock-search.component';
import { Constants } from '../../constants';
import { Flowbite } from '../../decorators/flowbite.decorator';
import { DrawerClosedDirective } from '../../directives/drawer-closed/drawer-closed.directive';
import {
  Holding,
  TransactionEditContext,
  TransactionType,
} from '../../models/portfolio';
import { Stock } from '../../models/stock';
import { MarketService } from '../../services/core/market.service';
import { StorageService } from '../../services/core/storage.service';
import { PortfolioService } from '../../services/portfolio.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare const Datepicker: any;

@Flowbite()
@Component({
  selector: 'app-transaction-drawer',
  imports: [
    CommonModule,
    FormsModule,
    DrawerClosedDirective,
    StockSearchComponent,
  ],
  templateUrl: './transaction-drawer.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionDrawerComponent implements AfterViewInit {
  private readonly storageService = inject(StorageService);
  private readonly marketService = inject(MarketService);
  private readonly portfolioService = inject(PortfolioService);

  private readonly dateInputRef = viewChild<ElementRef>('dateInput');

  public readonly mode = input<'add' | 'edit'>('add');
  public readonly editContext = input<TransactionEditContext | undefined>();
  public readonly drawerId = input('add-transaction-drawer');

  public readonly saved = output<void>();
  public readonly closed = output<void>();

  public readonly TransactionType = TransactionType;

  /**
   * Owned type state for add mode (selectable, default BUY). Edit mode keeps
   * using the readonly editContext type.
   */
  public readonly selectedType = signal<TransactionType>(TransactionType.BUY);

  public readonly name = signal('');
  public readonly date = signal('');
  public readonly price = signal(0);
  public readonly quantity = signal(0);
  public readonly charges = signal(0);
  /** Net cash actually received (dividend / rights-sell only; 0 = derive from qty×price). */
  public readonly amount = signal(0);
  /** Split only: old (ratioFrom) and new (ratioTo) face values. */
  public readonly ratioFrom = signal(0);
  public readonly ratioTo = signal(0);

  /** Single merged type dropdown value (rights/delisting subtypes collapse to their group). */
  public readonly dropdownValue = computed<string>(() => {
    const type = this.activeType();
    if (
      type === TransactionType.RIGHTS_SUBSCRIBE ||
      type === TransactionType.RIGHTS_SELL
    ) {
      return 'rights';
    }
    if (
      type === TransactionType.DELISTING_EXIT ||
      type === TransactionType.DELISTING_WRITEOFF
    ) {
      return 'delisting';
    }

    return type;
  });

  public readonly showRightsToggle = computed(
    () =>
      this.activeType() === TransactionType.RIGHTS_SUBSCRIBE ||
      this.activeType() === TransactionType.RIGHTS_SELL,
  );

  public readonly showDelistingToggle = computed(
    () =>
      this.activeType() === TransactionType.DELISTING_EXIT ||
      this.activeType() === TransactionType.DELISTING_WRITEOFF,
  );

  public readonly activeType = computed<TransactionType>(() =>
    this.mode() === 'edit'
      ? (this.editContext()?.transaction.type ?? this.selectedType())
      : this.selectedType(),
  );

  public readonly isEventType = computed(
    () =>
      this.activeType() !== TransactionType.BUY &&
      this.activeType() !== TransactionType.SELL,
  );

  public readonly isZeroPriceType = computed(
    () =>
      this.activeType() === TransactionType.BONUS ||
      this.activeType() === TransactionType.SPLIT ||
      this.activeType() === TransactionType.DELISTING_WRITEOFF,
  );

  public readonly searchMode = computed<'buy' | 'sell' | 'events'>(() => {
    const type = this.selectedType();
    if (type === TransactionType.BUY) return 'buy';
    if (
      type === TransactionType.DIVIDEND ||
      type === TransactionType.BONUS ||
      type === TransactionType.SPLIT
    ) {
      return 'events';
    }

    return 'sell';
  });

  public readonly priceLabel = computed(() => {
    switch (this.activeType()) {
      case TransactionType.DIVIDEND:
        return 'Dividend per share (₹)';
      case TransactionType.RIGHTS_SELL:
        return 'Price per right (₹)';
      case TransactionType.RIGHTS_SUBSCRIBE:
        return 'Rights issue price (₹)';
      case TransactionType.BUYBACK:
        return 'Buyback price (₹)';
      case TransactionType.DELISTING_EXIT:
        return 'Exit price (₹)';
      default:
        return 'Price';
    }
  });

  public readonly quantityLabel = computed(() => {
    switch (this.activeType()) {
      case TransactionType.DIVIDEND:
        return 'Eligible shares';
      case TransactionType.BONUS:
        return 'Extra shares received';
      case TransactionType.RIGHTS_SELL:
        return 'Rights sold';
      case TransactionType.RIGHTS_SUBSCRIBE:
        return 'Shares subscribed';
      case TransactionType.BUYBACK:
        return 'Accepted shares';
      default:
        return 'Quantity';
    }
  });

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
      default:
        return 'Transaction';
    }
  }

  public readonly gross = computed(() => this.price() * this.quantity());
  public readonly net = computed(() => {
    const sellLike =
      this.activeType() === TransactionType.SELL ||
      this.activeType() === TransactionType.BUYBACK ||
      this.activeType() === TransactionType.DELISTING_EXIT ||
      this.activeType() === TransactionType.RIGHTS_SELL;

    return this.gross() + (sellLike ? -this.charges() : this.charges());
  });

  public showSearchResults = signal(false);
  public showTransactionProgress = signal(false);
  public showStatusModal = signal(false);
  public transactionFormError = signal('');

  public stockSearchResults$: Observable<Stock[]>;

  public readonly selectedStock = signal<Stock | Holding | undefined>(
    undefined,
  );

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private datepicker?: any;

  constructor() {
    this.stockSearchResults$ = toObservable(this.name).pipe(
      debounceTime(Constants.configs.defaults.SEARCH_DEBOUNCE_TIME),
      distinctUntilChanged(),
      tap((query) => {
        this.showSearchResults.set(false);

        if (query !== this.selectedStock()?.name) {
          this.selectedStock.set(undefined);
        }
      }),
      filter(
        (query) =>
          query.length >= Constants.configs.defaults.MIN_SEARCH_CHARS &&
          query !== this.selectedStock()?.name,
      ),
      switchMap((query) =>
        iif(
          () => this.selectedType() === TransactionType.BUY,
          this.marketService.search(query),
          this.portfolioService.portfolio$.pipe(
            map((portfolio) =>
              portfolio.holdings.filter((holding) => {
                const type = this.selectedType();
                const allowsSoldOut =
                  type === TransactionType.DIVIDEND ||
                  type === TransactionType.BONUS ||
                  type === TransactionType.SPLIT;

                return (
                  (allowsSoldOut ||
                    (holding.quantity && holding.quantity > 0)) &&
                  holding.name.toLowerCase().includes(query.toLowerCase())
                );
              }),
            ),
          ),
        ),
      ),
      tap(() => {
        this.showSearchResults.set(true);
      }),
      share(),
    );

    effect(() => {
      const context = this.editContext();
      if (context) {
        this.selectedType.set(context.transaction.type);
        this.name.set(context.holdingName || '');
        this.price.set(context.transaction.price || 0);
        this.quantity.set(context.transaction.quantity || 0);
        this.charges.set(context.transaction.charges || 0);
        this.amount.set(context.transaction.amount || 0);
        this.ratioFrom.set(context.transaction.ratioFrom || 0);
        this.ratioTo.set(context.transaction.ratioTo || 0);

        this.datepicker?.setDate(
          new Date(context.transaction.date || Date.now()),
          { clear: true },
        );
      }
    });
  }

  public setTransactionType(type: TransactionType): void {
    this.selectedType.set(type);
    this.selectedStock.set(undefined);
  }

  public onTypeDropdownChange(value: string): void {
    if (value === 'rights') {
      this.setTransactionType(TransactionType.RIGHTS_SUBSCRIBE);
    } else if (value === 'delisting') {
      this.setTransactionType(TransactionType.DELISTING_EXIT);
    } else if (value) {
      this.setTransactionType(value as TransactionType);
    }
  }

  public ngAfterViewInit(): void {
    this.initDatepicker();
  }

  public async save(): Promise<void> {
    if (this.mode() === 'add') {
      await this.addTransaction();
    } else {
      await this.updateTransaction();
    }
  }

  public selectStock(stock: Stock | Holding): void {
    if (!stock.scripCode.isin) {
      this.marketService
        .getStock(stock.vendorCode.etm.primary)
        .pipe(
          switchMap((stockDetails) => {
            if (
              stockDetails &&
              (stockDetails.scripCode.nse || stockDetails.scripCode.bse)
            ) {
              return this.marketService
                .searchSecondary(
                  stockDetails.scripCode.nse ||
                    stockDetails.scripCode.bse ||
                    '',
                )
                .pipe(
                  map((searchResults) => {
                    if (searchResults.length > 0) {
                      const stockDetailsSecondary = searchResults.find(
                        (result) =>
                          (result.scripCode.isin &&
                            result.scripCode.isin ===
                              stockDetails.scripCode.isin) ||
                          (result.scripCode.nse &&
                            result.scripCode.nse ===
                              stockDetails.scripCode.nse) ||
                          (result.scripCode.bse &&
                            result.scripCode.bse ===
                              stockDetails.scripCode.bse),
                      );

                      return stockDetailsSecondary
                        ? {
                            ...stockDetails,
                            vendorCode: {
                              ...stockDetails.vendorCode,
                              mc: stockDetailsSecondary.vendorCode.mc,
                            },
                          }
                        : stockDetails;
                    } else {
                      return stockDetails;
                    }
                  }),
                );
            } else {
              return of(null);
            }
          }),
          take(1),
        )
        .subscribe((combinedStockDetails) => {
          if (combinedStockDetails) {
            this.selectedStock.set({
              ...stock,
              scripCode: combinedStockDetails.scripCode,
              vendorCode: {
                ...stock.vendorCode,
                mc: combinedStockDetails.vendorCode.mc,
              },
              details: combinedStockDetails.details,
              metrics: combinedStockDetails.metrics,
            });

            this.name.set(stock.name);
          } else {
            this.showTransactionFormError(
              'Unable to get the details of the selected stock!',
            );
          }
        });
    } else {
      this.selectedStock.set(stock);

      this.name.set(stock.name);
    }

    this.showSearchResults.set(false);
  }

  public resetForm(): void {
    this.selectedStock.set(undefined);
    this.selectedType.set(TransactionType.BUY);

    this.showSearchResults.set(false);

    this.name.set('');
    this.date.set(this.datepicker?.getDate('dd/mm/yyyy') || '');
    this.price.set(0);
    this.quantity.set(0);
    this.charges.set(0);
    this.amount.set(0);
    this.ratioFrom.set(0);
    this.ratioTo.set(0);

    this.resetDatepicker();

    this.datepicker?.hide();
  }

  public closeStatusModal(): void {
    this.showStatusModal.set(false);
  }

  private isValidForType(type: TransactionType): boolean {
    if (!this.date()) return false;
    if (this.charges() < 0) return false;

    switch (type) {
      case TransactionType.BONUS:
      case TransactionType.DELISTING_WRITEOFF:
        return this.quantity() > 0;
      case TransactionType.SPLIT:
        return this.ratioFrom() > 0 && this.ratioTo() > 0;
      case TransactionType.DIVIDEND:
        return this.quantity() > 0 && (this.amount() > 0 || this.price() > 0);
      case TransactionType.RIGHTS_SELL:
        return this.quantity() > 0 && (this.amount() > 0 || this.price() > 0);
      default:
        return this.price() > 0 && this.quantity() > 0;
    }
  }

  private buildTypeFields(type: TransactionType): {
    price: number;
    quantity: number;
    amount?: number;
    eligibleQuantity?: number;
    ratioFrom?: number;
    ratioTo?: number;
  } {
    switch (type) {
      case TransactionType.BONUS:
      case TransactionType.DELISTING_WRITEOFF:
        return { price: 0, quantity: this.quantity() };
      case TransactionType.SPLIT:
        return {
          price: 0,
          quantity: 0,
          ratioFrom: this.ratioFrom(),
          ratioTo: this.ratioTo(),
        };
      case TransactionType.DIVIDEND:
        return {
          price: this.price(),
          quantity: this.quantity(),
          eligibleQuantity: this.quantity(),
          ...(this.amount() > 0 ? { amount: this.amount() } : {}),
        };
      case TransactionType.RIGHTS_SELL:
        return {
          price: this.price(),
          quantity: this.quantity(),
          ...(this.amount() > 0 ? { amount: this.amount() } : {}),
        };
      default:
        return { price: this.price(), quantity: this.quantity() };
    }
  }

  private async addTransaction(): Promise<void> {
    const stock = this.selectedStock();
    if (stock && this.isValidForType(this.selectedType())) {
      const dateFragments = this.date().split('/');
      const date = new Date(
        `${dateFragments[2]}/${dateFragments[1]}/${dateFragments[0]}`,
      );

      if (date < new Date()) {
        this.showTransactionProgress.set(true);

        const transaction = {
          id: uuid(),
          type: this.selectedType(),
          date: date.getTime(),
          charges: this.charges(),
          ...this.buildTypeFields(this.selectedType()),
        };

        await this.storageService.addOrUpdate(stock, transaction);

        this.marketService.refresh();

        this.resetForm();

        this.showTransactionProgress.set(false);
        this.showStatusModal.set(true);
      } else {
        this.showTransactionFormError('Date is in future!');
      }
    } else {
      this.showTransactionFormError(
        'One or more field(s) containing invalid value(s)!',
      );
    }
  }

  private async updateTransaction(): Promise<void> {
    const ctx = this.editContext();

    if (ctx && this.isValidForType(ctx.transaction.type)) {
      const dateFragments = this.date().split('/');
      const date = new Date(
        `${dateFragments[2]}/${dateFragments[1]}/${dateFragments[0]}`,
      );

      if (date < new Date()) {
        this.showTransactionProgress.set(true);

        await this.storageService.updateTransaction(
          ctx.holdingId,
          ctx.transaction.id,
          {
            date: date.getTime(),
            charges: this.charges(),
            ...this.buildTypeFields(ctx.transaction.type),
          },
        );

        this.showTransactionProgress.set(false);
        this.showStatusModal.set(true);
      } else {
        this.showTransactionFormError('Date is in future!');
      }
    } else {
      this.showTransactionFormError(
        'One or more field(s) containing invalid value(s)!',
      );
    }
  }

  private showTransactionFormError(message: string): void {
    this.transactionFormError.set(message);

    setTimeout(() => {
      this.transactionFormError.set('');
    }, Constants.configs.defaults.FORM_ERROR_CLEAR_DELAY);
  }

  private resetDatepicker(): void {
    this.datepicker?.setDate(Date.now(), { clear: true });
  }

  private initDatepicker(): void {
    const dateInputRef = this.dateInputRef();

    if (dateInputRef) {
      this.datepicker = new Datepicker(dateInputRef.nativeElement, {
        autohide: true,
        format: 'dd/mm/yyyy',
        todayBtn: true,
        clearBtn: true,
        todayBtnMode: 1,
        todayHighlight: true,
        maxDate: Date.now(),
      });

      dateInputRef.nativeElement.addEventListener(
        'changeDate',
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (e: any) => {
          const value = e.target.value;

          this.date.set(value);
        },
      );

      this.resetDatepicker();
    }
  }
}
