import { CommonModule } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { v4 as uuid } from 'uuid';

import { Flowbite } from '../../decorators/flowbite.decorator';
import { Holding, Transaction, TransactionType } from '../../models/portfolio';
import { Stock } from '../../models/stock';
import { MarketService } from '../../services/core/market.service';
import { StorageService } from '../../services/core/storage.service';
import { PortfolioService } from '../../services/portfolio.service';
import {
  ddMmYyyyToEpoch,
  isoToDdMmYyyy,
  todayIstDateString,
} from '../../utils/corporate-action.utils';
import { calculateHoldingStateAtDate } from '../../utils/transaction.utils';
import { StockSearchComponent } from '../stock-search/stock-search.component';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare const Datepicker: any;

@Flowbite()
@Component({
  selector: 'app-merger-wizard',
  imports: [CommonModule, FormsModule, StockSearchComponent],
  templateUrl: './merger-wizard.component.html',
  styleUrl: './merger-wizard.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MergerWizardComponent implements AfterViewInit {
  private readonly dateInputRef = viewChild<ElementRef>('dateInput');

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private datepicker?: any;
  private readonly portfolioService = inject(PortfolioService);
  private readonly storageService = inject(StorageService);
  private readonly marketService = inject(MarketService);

  public readonly open = input(false);
  public readonly closed = output<void>();
  public readonly saved = output<void>();

  public readonly portfolio = toSignal(this.portfolioService.portfolio$, {
    initialValue: undefined,
  });

  public readonly oldStockQuery = signal('');
  private readonly selectedOldHoldingSignal = signal<Holding | undefined>(
    undefined,
  );
  public readonly newStockQuery = signal('');
  public readonly newStock = signal<Stock | undefined>(undefined);
  public readonly date = signal(isoToDdMmYyyy(todayIstDateString()));
  public readonly quantityOut = signal(0);
  public readonly quantityIn = signal(0);
  public readonly cashReceived = signal(0);
  public readonly note = signal('');
  public readonly error = signal('');
  public readonly saving = signal(false);

  public readonly oldHoldings = computed(() =>
    (this.portfolio()?.holdings ?? []).filter((h) => (h.quantity || 0) > 0),
  );

  public selectedOldHolding(): Holding | undefined {
    return this.selectedOldHoldingSignal();
  }

  public selectOldHolding(stock: Stock | Holding): void {
    const stockId = (stock as Holding).id;
    const holding = stockId
      ? this.oldHoldings().find((h) => h.id === stockId)
      : this.oldHoldings().find(
          (h) =>
            h.vendorCode?.etm?.primary &&
            h.vendorCode.etm.primary === stock.vendorCode?.etm?.primary,
        );
    this.selectedOldHoldingSignal.set(holding);
    this.quantityOut.set(holding?.quantity ?? 0);
  }

  public selectNewStock(stock: Stock): void {
    this.newStock.set(stock);
    this.newStockQuery.set(stock.name);
  }

  public close(): void {
    this.closed.emit();
  }

  public async save(): Promise<void> {
    this.error.set('');
    const oldHolding = this.selectedOldHolding();
    const dateEpoch = this.date() ? ddMmYyyyToEpoch(this.date()) : NaN;

    if (!oldHolding?.id) return this.fail('Select the company you held.');
    if (!this.date() || Number.isNaN(dateEpoch) || dateEpoch > Date.now()) {
      return this.fail('Date is in future or invalid!');
    }
    if (this.quantityOut() <= 0) {
      return this.fail('Shares converted out must be greater than 0!');
    }
    if (this.quantityIn() < 0 || this.cashReceived() < 0) {
      return this.fail('Received shares/cash cannot be negative!');
    }
    if (this.quantityIn() > 0 && !this.newStock()) {
      return this.fail('Select the new company you received shares of!');
    }
    if (this.quantityIn() === 0 && this.cashReceived() <= 0) {
      return this.fail('Enter shares received or cash received!');
    }

    // Snapshot strictly before the conversion date.
    const snapshot = calculateHoldingStateAtDate(
      oldHolding.transactions,
      dateEpoch - 1,
    );
    if (this.quantityOut() > snapshot.quantity) {
      return this.fail(
        `You held only ${snapshot.quantity} shares on that date!`,
      );
    }

    const carriedInvestment =
      snapshot.investment * (this.quantityOut() / snapshot.quantity);
    const groupId = uuid();

    this.saving.set(true);
    try {
      const outTransaction: Transaction = {
        id: uuid(),
        type: TransactionType.MERGER_OUT,
        date: dateEpoch,
        quantity: this.quantityOut(),
        price: 0,
        amount: this.cashReceived() || 0,
        carriedInvestment,
        groupId,
        ...(this.note() ? { note: this.note() } : {}),
      };
      await this.storageService.addOrUpdate(oldHolding, outTransaction);

      if (this.quantityIn() > 0) {
        const newStock = await this.enrichStock(this.newStock() as Stock);
        const netCarried = Math.max(carriedInvestment - this.cashReceived(), 0);
        const inTransaction: Transaction = {
          id: uuid(),
          type: TransactionType.MERGER_IN,
          date: dateEpoch,
          quantity: this.quantityIn(),
          // Synthetic carried cost/share (not market price).
          price: netCarried / this.quantityIn(),
          groupId,
          note: 'Carried cost from merger',
          ...(this.note() ? { note: this.note() } : {}),
        };
        await this.storageService.addOrUpdate(newStock, inTransaction);
      }

      this.marketService.refresh();
      this.resetForm();
      this.saved.emit();
      this.closed.emit();
    } catch {
      this.fail('Unable to save merger. Please try again!');
    } finally {
      this.saving.set(false);
    }
  }

  private fail(message: string): void {
    this.error.set(message);
  }

  private resetForm(): void {
    this.selectedOldHoldingSignal.set(undefined);
    this.oldStockQuery.set('');
    this.newStock.set(undefined);
    this.newStockQuery.set('');
    this.date.set(isoToDdMmYyyy(todayIstDateString()));
    this.datepicker?.setDate(Date.now(), { clear: true });
    this.quantityOut.set(0);
    this.quantityIn.set(0);
    this.cashReceived.set(0);
    this.note.set('');
  }

  private async enrichStock(stock: Stock): Promise<Stock> {
    if (stock.scripCode?.isin || !stock.vendorCode?.etm?.primary) {
      return stock;
    }

    const details = await this.marketService
      .getStock(stock.vendorCode.etm.primary)
      .toPromise()
      .catch(() => null);

    return details
      ? {
          ...stock,
          scripCode: details.scripCode,
          vendorCode: details.vendorCode,
          details: details.details ?? stock.details,
          metrics: details.metrics ?? stock.metrics,
        }
      : stock;
  }

  public ngAfterViewInit(): void {
    this.initDatepicker();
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
    }
  }
}
