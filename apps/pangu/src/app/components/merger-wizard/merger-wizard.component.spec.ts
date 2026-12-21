import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LOGGER } from '@nidhi/shared-logger';
import { BehaviorSubject, of, throwError } from 'rxjs';

import { TransactionType } from '../../models/portfolio';
import { Stock } from '../../models/stock';
import { MarketService } from '../../services/core/market.service';
import { StorageService } from '../../services/core/storage.service';
import { PortfolioService } from '../../services/portfolio.service';
import { MergerWizardComponent } from './merger-wizard.component';

const ist = (ymd: string): number => Date.parse(`${ymd}T00:00:00+05:30`);

const oldHolding = {
  id: 'old1',
  name: 'Old Co',
  scripCode: { isin: 'INEOLD000001', nse: 'OLDCO' },
  vendorCode: { etm: { primary: '9999', chart: 'OLDCOEQ' } },
  quantity: 100,
  transactions: [
    {
      id: 'b1',
      type: TransactionType.BUY,
      date: ist('2024-01-01'),
      quantity: 100,
      price: 500,
    },
  ],
};

const newStock: Stock = {
  name: 'New Co',
  scripCode: { isin: 'INENEW000001', nse: 'NEWCO' },
  vendorCode: { etm: { primary: '8888', chart: 'NEWCOEQ' } },
} as Stock;

const portfolioSubject = new BehaviorSubject<unknown>({
  holdings: [],
});

describe('MergerWizardComponent', () => {
  let component: MergerWizardComponent;
  let fixture: ComponentFixture<MergerWizardComponent>;
  let storageMock: { addOrUpdate: jest.Mock };
  let marketMock: { getStock: jest.Mock; refresh: jest.Mock };

  beforeEach(async () => {
    portfolioSubject.next({ holdings: [oldHolding] });
    storageMock = {
      addOrUpdate: jest.fn().mockResolvedValue(undefined),
    };
    marketMock = {
      getStock: jest.fn().mockReturnValue(of(newStock)),
      refresh: jest.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [MergerWizardComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: LOGGER,
          useValue: {
            error: jest.fn(),
            warn: jest.fn(),
            info: jest.fn(),
            captureException: jest.fn(),
          },
        },
      ],
    })
      .overrideComponent(MergerWizardComponent, {
        set: {
          providers: [
            {
              provide: PortfolioService,
              useValue: {
                portfolio$: of({
                  holdings: [
                    oldHolding,
                    { ...oldHolding, id: 'sold1', quantity: 0 },
                    { ...oldHolding, id: 'noqty1', quantity: undefined },
                  ],
                }),
              },
            },
            { provide: StorageService, useValue: storageMock },
            { provide: MarketService, useValue: marketMock },
          ],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(MergerWizardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('prefills quantity out from the selected holding', () => {
    component.selectOldHolding(oldHolding as never);
    expect(component.quantityOut()).toBe(100);
  });

  it('selects the held company by vendor code from search results', () => {
    component.selectOldHolding({
      name: 'Old Co',
      vendorCode: { etm: { primary: '9999' } },
    } as never);
    expect(component.selectedOldHolding()?.id).toBe('old1');
    expect(component.quantityOut()).toBe(100);
  });

  it('clears selection when searched company is not held', () => {
    component.selectOldHolding(oldHolding as never);
    component.selectOldHolding({ name: 'Unheld Co' } as never);
    expect(component.selectedOldHolding()).toBeUndefined();
    expect(component.quantityOut()).toBe(0);
  });

  it('shows an error when saving without an old holding', async () => {
    await component.save();
    expect(component.error()).toContain('Select the company');
  });

  it('rejects future conversion dates', async () => {
    component.selectOldHolding(oldHolding as never);
    component.date.set('01/01/2999');
    await component.save();
    expect(component.error()).toContain('future');
  });

  it('rejects quantity out above shares held on that date', async () => {
    component.selectOldHolding(oldHolding as never);
    component.date.set('01/01/2025');
    component.quantityOut.set(101);
    component.quantityIn.set(70);
    component.selectNewStock(newStock);
    await component.save();
    expect(component.error()).toContain('only 100 shares');
    expect(storageMock.addOrUpdate).not.toHaveBeenCalled();
  });

  it('requires a new stock when shares are received', async () => {
    component.selectOldHolding(oldHolding as never);
    component.date.set('01/01/2025');
    component.quantityIn.set(70);
    await component.save();
    expect(component.error()).toContain('new company');
  });

  it('saves a full merger with carried cost minus cash', async () => {
    const saved = jest.fn();
    const closed = jest.fn();
    component.saved.subscribe(saved);
    component.closed.subscribe(closed);

    component.selectOldHolding(oldHolding as never);
    component.date.set('01/01/2025');
    component.quantityIn.set(70);
    component.cashReceived.set(2000);
    component.selectNewStock(newStock);
    component.note.set('Family merger');
    await component.save();

    expect(component.error()).toBe('');
    expect(storageMock.addOrUpdate).toHaveBeenCalledTimes(2);
    const outTxn = storageMock.addOrUpdate.mock.calls[0][1];
    const inTxn = storageMock.addOrUpdate.mock.calls[1][1];
    expect(outTxn.type).toBe(TransactionType.MERGER_OUT);
    expect(outTxn.carriedInvestment).toBe(50000);
    expect(outTxn.amount).toBe(2000);
    expect(outTxn.groupId).toBe(inTxn.groupId);
    expect(inTxn.type).toBe(TransactionType.MERGER_IN);
    expect(inTxn.price).toBeCloseTo(48000 / 70);
    expect(saved).toHaveBeenCalled();
    expect(closed).toHaveBeenCalled();
    expect(marketMock.refresh).toHaveBeenCalled();
  });

  it('saves an all-cash merger with only the out leg', async () => {
    component.selectOldHolding(oldHolding as never);
    component.date.set('01/01/2025');
    component.quantityIn.set(0);
    component.cashReceived.set(52000);
    await component.save();

    expect(storageMock.addOrUpdate).toHaveBeenCalledTimes(1);
    expect(storageMock.addOrUpdate.mock.calls[0][1].type).toBe(
      TransactionType.MERGER_OUT,
    );
  });

  it('rejects zero shares converted out', async () => {
    component.selectOldHolding(oldHolding as never);
    component.date.set('01/01/2025');
    component.quantityOut.set(0);
    await component.save();
    expect(component.error()).toContain('greater than 0');
  });

  it('rejects negative received shares', async () => {
    component.selectOldHolding(oldHolding as never);
    component.date.set('01/01/2025');
    component.quantityIn.set(-1);
    await component.save();
    expect(component.error()).toContain('cannot be negative');
  });

  it('rejects zero shares and zero cash received', async () => {
    component.selectOldHolding(oldHolding as never);
    component.date.set('01/01/2025');
    component.quantityIn.set(0);
    component.cashReceived.set(0);
    await component.save();
    expect(component.error()).toContain('Enter shares received');
  });

  it('shows an error when storage fails', async () => {
    storageMock.addOrUpdate.mockRejectedValueOnce(new Error('db down'));
    component.selectOldHolding(oldHolding as never);
    component.date.set('01/01/2025');
    component.quantityIn.set(0);
    component.cashReceived.set(52000);
    await component.save();
    expect(component.error()).toContain('Unable to save');
  });

  it('enriches a new stock without ISIN via market details', async () => {
    const bareStock = {
      name: 'New Co',
      scripCode: {},
      vendorCode: { etm: { primary: '8888', chart: 'NEWCOEQ' } },
    } as Stock;
    component.selectOldHolding(oldHolding as never);
    component.date.set('01/01/2025');
    component.quantityIn.set(70);
    component.selectNewStock(bareStock);
    await component.save();
    expect(marketMock.getStock).toHaveBeenCalledWith('8888');
    expect(storageMock.addOrUpdate.mock.calls[1][0].scripCode.isin).toBe(
      'INENEW000001',
    );
  });

  it('falls back to the bare stock when market details are unavailable', async () => {
    marketMock.getStock.mockReturnValueOnce(
      throwError(() => new Error('down')),
    );
    const bareStock = {
      name: 'New Co',
      scripCode: {},
      vendorCode: { etm: { primary: '8888', chart: 'NEWCOEQ' } },
    } as Stock;
    component.selectOldHolding(oldHolding as never);
    component.date.set('01/01/2025');
    component.quantityIn.set(70);
    component.selectNewStock(bareStock);
    await component.save();
    expect(storageMock.addOrUpdate).toHaveBeenCalledTimes(2);
    expect(storageMock.addOrUpdate.mock.calls[1][0]).toEqual(bareStock);
  });

  it('excludes zero/undefined quantity holdings from old holdings', () => {
    expect(component.oldHoldings().map((h) => h.id)).toEqual(['old1']);
    component.selectOldHolding({
      id: 'missing',
      vendorCode: { etm: { primary: 'missing' } },
    } as never);
    expect(component.quantityOut()).toBe(0);
  });

  it('rejects an empty conversion date', async () => {
    component.selectOldHolding(oldHolding as never);
    component.date.set('');
    await component.save();
    expect(component.error()).toContain('future or invalid');
  });

  it('enriches without details falls back to stock details', async () => {
    marketMock.getStock.mockReturnValueOnce(
      of({ ...newStock, scripCode: { isin: 'INENEW000001' } }),
    );
    const bareStock = {
      name: 'New Co',
      scripCode: {},
      details: { sector: { id: '1', name: 'S' } },
      vendorCode: { etm: { primary: '8888', chart: 'NEWCOEQ' } },
    } as unknown as Stock;
    component.selectOldHolding(oldHolding as never);
    component.date.set('01/01/2025');
    component.quantityIn.set(70);
    component.selectNewStock(bareStock);
    await component.save();
    expect(storageMock.addOrUpdate.mock.calls[1][0].details).toEqual(
      bareStock.details,
    );
  });

  it('skips enrichment when the new stock has no company id', async () => {
    const bareStock = {
      name: 'New Co',
      scripCode: {},
      vendorCode: { etm: { primary: '' } },
    } as unknown as Stock;
    component.selectOldHolding(oldHolding as never);
    component.date.set('01/01/2025');
    component.quantityIn.set(70);
    component.selectNewStock(bareStock);
    await component.save();
    expect(marketMock.getStock).not.toHaveBeenCalled();
    expect(storageMock.addOrUpdate).toHaveBeenCalledTimes(2);
  });

  it('selecting a holding without quantity sets zero quantity out', () => {
    component.selectOldHolding({
      ...oldHolding,
      id: 'noqty1',
      quantity: undefined,
    } as never);
    expect(component.quantityOut()).toBe(0);
  });

  it('uses market details and metrics when enrichment provides them', async () => {
    const enriched = {
      ...newStock,
      details: { sector: { id: '9', name: 'Chemicals' } },
      metrics: { pe: 12 },
    } as unknown as Stock;
    marketMock.getStock.mockReturnValueOnce(of(enriched));
    const bareStock = {
      name: 'New Co',
      scripCode: {},
      vendorCode: { etm: { primary: '8888', chart: 'NEWCOEQ' } },
    } as Stock;
    component.selectOldHolding(oldHolding as never);
    component.date.set('01/01/2025');
    component.quantityIn.set(70);
    component.selectNewStock(bareStock);
    await component.save();
    expect(storageMock.addOrUpdate.mock.calls[1][0].details).toEqual(
      enriched.details,
    );
    expect(storageMock.addOrUpdate.mock.calls[1][0].metrics).toEqual(
      enriched.metrics,
    );
  });

  it('oldHoldings is empty when portfolio has not emitted', async () => {
    const { NEVER } = await import('rxjs');
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [MergerWizardComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: LOGGER,
          useValue: {
            error: jest.fn(),
            warn: jest.fn(),
            info: jest.fn(),
            captureException: jest.fn(),
          },
        },
      ],
    })
      .overrideComponent(MergerWizardComponent, {
        set: {
          providers: [
            {
              provide: PortfolioService,
              useValue: { portfolio$: NEVER },
            },
            { provide: StorageService, useValue: storageMock },
            { provide: MarketService, useValue: marketMock },
          ],
        },
      })
      .compileComponents();

    const freshFixture = TestBed.createComponent(MergerWizardComponent);
    freshFixture.detectChanges();
    expect(freshFixture.componentInstance.oldHoldings()).toEqual([]);
    freshFixture.destroy();
  });

  it('selectedOldHolding is undefined without a selection', () => {
    expect(component.selectedOldHolding()).toBeUndefined();
  });

  it('close emits closed', () => {
    const closed = jest.fn();
    component.closed.subscribe(closed);
    component.close();
    expect(closed).toHaveBeenCalled();
  });
});
