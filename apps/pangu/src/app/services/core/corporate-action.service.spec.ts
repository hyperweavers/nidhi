import { TestBed } from '@angular/core/testing';
import { LOGGER } from '@nidhi/shared-logger';
import { BehaviorSubject, EMPTY, of } from 'rxjs';

import { PendingCorporateEvent } from '../../models/corporate-action';
import { Holding, TransactionType } from '../../models/portfolio';
import { EtCorporateActions } from '../../models/vendor/et-corporate';
import { CorporateActionService } from './corporate-action.service';
import { MarketService } from './market.service';
import { StorageService } from './storage.service';

const ist = (ymd: string): number => Date.parse(`${ymd}T00:00:00+05:30`);

function etFixture(): EtCorporateActions {
  return {
    dividend: [
      {
        companyId: '13616',
        value: 19,
        dividendType: 'Interim',
        percent: 1900,
        xdDateStr: '12-11-2026',
        xdDateLong: ist('2026-11-12'),
        announcementDateStr: '28-10-2026',
        announcementDateLong: ist('2026-10-28'),
        companyName: 'Hindustan Unilever Ltd.',
      },
      {
        // Before the holding was bought -> not eligible, must be skipped.
        companyId: '13616',
        value: 10,
        dividendType: 'Final',
        percent: 1000,
        xdDateStr: '01-01-2025',
        xdDateLong: ist('2025-01-01'),
        announcementDateStr: '01-12-2024',
        announcementDateLong: ist('2024-12-01'),
      },
      {
        // Upcoming placeholder with no amount yet -> upcoming, not apply-ready.
        companyId: '13616',
        value: 0,
        dividendType: 'Interim',
        percent: 0,
        xdDateStr: '20-12-2026',
        xdDateLong: ist('2026-12-20'),
        announcementDateStr: '01-12-2026',
        announcementDateLong: ist('2026-12-01'),
      },
    ],
    bonus: [
      {
        companyId: '13616',
        dateOfAnnouncementStr: '01-11-2026',
        dateOfAnnouncementLong: ist('2026-11-01'),
        recordDateStr: '20-11-2026',
        recordDateLong: ist('2026-11-20'),
        xbDateStr: '20-11-2026',
        xbDateLong: ist('2026-11-20'),
        ratioExisting: 1,
        ratioOfferred: 1,
      },
    ],
    split: [
      {
        companyId: '13616',
        oldFaceValue: 10,
        newFaceValue: 2,
        dateOfAnnouncementStr: '01-11-2026',
        dateOfAnnouncementLong: ist('2026-11-01'),
        recordDateStr: '25-11-2026',
        recordDateLong: ist('2026-11-25'),
        xsDateStr: '25-11-2026',
        xsDateLong: ist('2026-11-25'),
      },
    ],
    rights: [
      {
        companyId: '13616',
        dateOfAnnouncementStr: '01-11-2026',
        dateOfAnnouncementLong: ist('2026-11-01'),
        recordDateStr: '27-11-2026',
        recordDateLong: ist('2026-11-27'),
        xrDateStr: '27-11-2026',
        xrDateLong: ist('2026-11-27'),
        ratioExisting: 15,
        ratioOffering: 1,
        faceValueExistingInstrument: 10,
        faceValueOfferedInstrument: 10,
        rightsPremium: 1247,
      },
    ],
  };
}

function holdingFixture(pending: PendingCorporateEvent[] = []): Holding {
  return {
    id: 'h1',
    name: 'Hindustan Unilever',
    scripCode: { isin: 'INE000A01000', nse: 'HINDUNILVR' },
    vendorCode: { etm: { primary: '13616', chart: 'HINDUNILVREQ' } },
    transactions: [
      {
        id: 'b1',
        type: TransactionType.BUY,
        date: ist('2026-01-01'),
        quantity: 200,
        price: 100,
      },
    ],
    pendingCorporateEvents: pending,
  } as Holding;
}

describe('CorporateActionService', () => {
  let service: CorporateActionService;
  let marketMock: { getCorporateActions: jest.Mock; refresh: jest.Mock };
  let storageMock: {
    stocks$: BehaviorSubject<Holding[]>;
    setPendingCorporateEvents: jest.Mock;
    updatePendingEventStatus: jest.Mock;
    applyPendingCorporateEvent: jest.Mock;
  };

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-16T10:00:00+05:30'));

    marketMock = {
      getCorporateActions: jest.fn().mockReturnValue(of(etFixture())),
      refresh: jest.fn(),
    };
    storageMock = {
      stocks$: new BehaviorSubject<Holding[]>([]),
      setPendingCorporateEvents: jest.fn().mockResolvedValue(undefined),
      updatePendingEventStatus: jest.fn().mockResolvedValue(undefined),
      applyPendingCorporateEvent: jest.fn().mockResolvedValue(undefined),
    };

    TestBed.configureTestingModule({
      providers: [
        {
          provide: LOGGER,
          useValue: {
            error: jest.fn(),
            warn: jest.fn(),
            info: jest.fn(),
            captureException: jest.fn(),
          },
        },
        { provide: MarketService, useValue: marketMock },
        { provide: StorageService, useValue: storageMock },
      ],
    });

    service = TestBed.inject(CorporateActionService);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  it('builds eligible suggestions and skips ineligible dividends', async () => {
    await service.syncHoldings([holdingFixture()]);

    expect(storageMock.setPendingCorporateEvents).toHaveBeenCalledTimes(1);
    const [, events] = storageMock.setPendingCorporateEvents.mock.calls[0] as [
      string,
      PendingCorporateEvent[],
    ];
    const bySection = Object.fromEntries(
      events
        .filter(
          (e) => e.section !== 'dividend' || (e.dividendPerShare || 0) > 0,
        )
        .map((e) => [e.section, e]),
    );

    // dividend, upcoming placeholder dividend, bonus, split, rights
    expect(events).toHaveLength(5);
    expect(bySection.dividend.key).toBe('dividend:2026-11-12:19');
    expect(bySection.dividend.eligibleQuantity).toBe(200);
    expect(bySection.dividend.status).toBe('pending');
    expect(bySection.bonus.ratioOffered).toBe(1);
    expect(bySection.split.oldFaceValue).toBe(10);
    expect(bySection.rights.rightsPremium).toBe(1247);
    expect(events.some((e) => e.key.includes('2025-01-01'))).toBe(false);
    expect(
      events.find((e) => e.section === 'dividend' && e.dividendPerShare === 0)
        ?.status,
    ).toBe('upcoming');
  });

  it('does not duplicate suggestions already present or applied', async () => {
    const existing: PendingCorporateEvent = {
      key: 'dividend:2026-11-12:19',
      source: 'et',
      section: 'dividend',
      exDate: '2026-11-12',
      dividendPerShare: 19,
      eligibleQuantity: 200,
      status: 'rejected',
      firstSeenAt: 1,
    };

    await service.syncHoldings([holdingFixture([existing])]);

    const [, events] = storageMock.setPendingCorporateEvents.mock.calls[0] as [
      string,
      PendingCorporateEvent[],
    ];
    expect(
      events.filter((e) => e.key === 'dividend:2026-11-12:19'),
    ).toHaveLength(1);
    expect(events.find((e) => e.key === 'dividend:2026-11-12:19')?.status).toBe(
      'rejected',
    );
  });

  it('promotes upcoming suggestions whose ex-date has passed', async () => {
    const upcoming: PendingCorporateEvent = {
      key: 'dividend:2026-11-12:19',
      source: 'et',
      section: 'dividend',
      exDate: '2026-11-12',
      dividendPerShare: 19,
      eligibleQuantity: 200,
      status: 'upcoming',
      firstSeenAt: 1,
    };

    await service.syncHoldings([holdingFixture([upcoming])]);

    const [, events] = storageMock.setPendingCorporateEvents.mock.calls[0] as [
      string,
      PendingCorporateEvent[],
    ];
    expect(events.find((e) => e.key === 'dividend:2026-11-12:19')?.status).toBe(
      'pending',
    );
  });

  it('auto-syncs stale holdings emitted by storage', async () => {
    const subject = storageMock.stocks$ as BehaviorSubject<Holding[]>;
    subject.next([holdingFixture()]);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(marketMock.getCorporateActions).toHaveBeenCalled();
    expect(storageMock.setPendingCorporateEvents).toHaveBeenCalled();
  });

  it('refreshNow syncs all holdings regardless of throttle', async () => {
    (storageMock.stocks$ as BehaviorSubject<Holding[]>).next([
      holdingFixture(),
    ]);
    // Let the constructor-triggered sync finish first.
    await Promise.resolve();
    await Promise.resolve();
    jest.clearAllMocks();
    marketMock.getCorporateActions.mockReturnValue(of(etFixture()));
    storageMock.setPendingCorporateEvents.mockResolvedValue(undefined);

    await service.refreshNow();
    expect(marketMock.getCorporateActions).toHaveBeenCalled();
  });

  it('swallows sync failures without writing suggestions', async () => {
    marketMock.getCorporateActions.mockImplementation(() => {
      throw new Error('network down');
    });
    await service.syncHoldings([holdingFixture()]);
    expect(storageMock.setPendingCorporateEvents).not.toHaveBeenCalled();
  });

  it('rejectEvent delegates to storage', async () => {
    await service.rejectEvent('h1', 'dividend:2026-11-12:19');
    expect(storageMock.updatePendingEventStatus).toHaveBeenCalledWith(
      'h1',
      'dividend:2026-11-12:19',
      'rejected',
    );
  });

  it('skips events already applied as transactions (sourceEventId)', async () => {
    const holding = holdingFixture();
    holding.transactions = [
      ...holding.transactions,
      {
        id: 'd1',
        type: TransactionType.DIVIDEND,
        date: ist('2026-11-12'),
        quantity: 200,
        price: 19,
        amount: 3800,
        sourceEventId: 'dividend:2026-11-12:19',
      },
    ];
    await service.syncHoldings([holding]);
    const [, events] = storageMock.setPendingCorporateEvents.mock.calls[0] as [
      string,
      PendingCorporateEvent[],
    ];
    expect(events.some((e) => e.key === 'dividend:2026-11-12:19')).toBe(false);
  });

  it('ignores rows for other companies and unidentifiable holdings', async () => {
    const fixture = etFixture();
    fixture.dividend = [{ ...fixture.dividend[0], companyId: '9999' }];
    marketMock.getCorporateActions.mockReturnValueOnce(of(fixture));
    await service.syncHoldings([
      holdingFixture(),
      {
        id: 'noetm',
        transactions: [],
        vendorCode: { etm: { primary: '' } },
      } as unknown as Holding,
    ]);
    const dividendEvents = (
      storageMock.setPendingCorporateEvents.mock
        .calls[0][1] as PendingCorporateEvent[]
    ).filter((e) => e.section === 'dividend');
    expect(dividendEvents).toHaveLength(0);
    // The unidentifiable holding is never written.
    expect(
      storageMock.setPendingCorporateEvents.mock.calls.some(
        (c) => c[0] === 'noetm',
      ),
    ).toBe(false);
  });

  it('returns without writing when the API yields no actions', async () => {
    marketMock.getCorporateActions.mockReturnValueOnce(EMPTY);
    await service.syncHoldings([holdingFixture()]);
    expect(storageMock.setPendingCorporateEvents).not.toHaveBeenCalled();
  });

  it('guards against concurrent syncs', async () => {
    const first = service.syncHoldings([holdingFixture()]);
    const second = service.syncHoldings([holdingFixture()]);
    await Promise.all([first, second]);
    expect(marketMock.getCorporateActions).toHaveBeenCalledTimes(1);
  });

  it('auto-sync skips fresh holdings and holdings without company id', async () => {
    const subject = storageMock.stocks$ as BehaviorSubject<Holding[]>;
    const fresh = {
      ...holdingFixture(),
      id: 'fresh1',
      lastCorporateSyncAt: Date.now(),
    };
    const noId = {
      ...holdingFixture(),
      id: 'noid1',
      vendorCode: { etm: { primary: '' } },
    } as unknown as Holding;
    subject.next([fresh, noId, holdingFixture()]);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    const writtenIds = storageMock.setPendingCorporateEvents.mock.calls.map(
      (c) => c[0],
    );
    expect(writtenIds).toContain('h1');
    expect(writtenIds).not.toContain('fresh1');
    expect(writtenIds).not.toContain('noid1');
  });

  it('refreshNow tolerates holdings without company ids', async () => {
    (storageMock.stocks$ as BehaviorSubject<Holding[]>).next([
      holdingFixture(),
      {
        id: 'noid1',
        transactions: [],
        vendorCode: { etm: { primary: '' } },
      } as unknown as Holding,
    ]);
    await Promise.resolve();
    await Promise.resolve();
    jest.clearAllMocks();
    marketMock.getCorporateActions.mockReturnValue(of(etFixture()));
    storageMock.setPendingCorporateEvents.mockResolvedValue(undefined);
    await service.refreshNow();
    expect(marketMock.getCorporateActions).toHaveBeenCalledTimes(1);
  });

  it('syncHoldings with only unidentifiable holdings makes no API call', async () => {
    await service.syncHoldings([
      {
        id: 'noid1',
        transactions: [],
        vendorCode: { etm: { primary: '' } },
      } as unknown as Holding,
    ]);
    expect(marketMock.getCorporateActions).not.toHaveBeenCalled();
  });

  it('keeps future suggestions upcoming and skips dateless dividends', async () => {
    const future: PendingCorporateEvent = {
      key: 'dividend:2027-01-01:10',
      source: 'et',
      section: 'dividend',
      exDate: '2027-01-01',
      dividendPerShare: 10,
      eligibleQuantity: 200,
      status: 'upcoming',
      firstSeenAt: 1,
    };
    const fixture = etFixture();
    fixture.dividend = [
      ...fixture.dividend,
      {
        companyId: '13616',
        value: 5,
        dividendType: 'Final',
        percent: 50,
        xdDateStr: '',
        xdDateLong: 0,
        announcementDateStr: '',
        announcementDateLong: 0,
      },
    ];
    marketMock.getCorporateActions.mockReturnValueOnce(of(fixture));

    await service.syncHoldings([holdingFixture([future])]);

    const [, events] = storageMock.setPendingCorporateEvents.mock.calls[0] as [
      string,
      PendingCorporateEvent[],
    ];
    expect(events.find((e) => e.key === 'dividend:2027-01-01:10')?.status).toBe(
      'upcoming',
    );
    expect(events.some((e) => e.dividendPerShare === 5)).toBe(false);
  });

  it('applyEvent delegates to storage and refreshes prices', async () => {
    const transaction = {
      id: 'tx1',
      type: TransactionType.DIVIDEND,
      date: ist('2026-11-12'),
      quantity: 200,
      price: 19,
      amount: 3800,
    };

    await service.applyEvent('h1', 'dividend:2026-11-12:19', transaction);

    expect(storageMock.applyPendingCorporateEvent).toHaveBeenCalledWith(
      'h1',
      'dividend:2026-11-12:19',
      transaction,
    );
    expect(marketMock.refresh).toHaveBeenCalled();
  });
});
