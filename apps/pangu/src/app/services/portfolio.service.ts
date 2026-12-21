import { Injectable, inject } from '@angular/core';
import {
  Observable,
  concatMap,
  from,
  map,
  of,
  shareReplay,
  switchMap,
  tap,
} from 'rxjs';
import { v4 as uuid } from 'uuid';

import { db } from '../db/app.db';
import { Direction } from '../models/market';
import { Holding, Portfolio } from '../models/portfolio';
import { Stock } from '../models/stock';
import { calculateHoldingState } from '../utils/transaction.utils';
import {
  calculateHoldingXirr,
  calculatePortfolioXirr,
} from '../utils/xirr.utils';
import { MarketService } from './core/market.service';
import { StorageService } from './core/storage.service';

@Injectable({
  providedIn: 'root',
})
export class PortfolioService {
  private readonly marketService = inject(MarketService);

  public portfolio$: Observable<Portfolio>;

  private enriching = false;

  constructor() {
    const storageService = inject(StorageService);

    this.portfolio$ = from(storageService.stocks$)
      .pipe(
        switchMap((storageStocks) => {
          const codes = storageStocks
            .map((storageStock) => storageStock.vendorCode?.etm?.primary)
            .filter(Boolean) as string[];

          const marketStocks$ =
            codes.length > 0
              ? this.marketService.getStocks(codes)
              : of<Stock[]>([]);

          return marketStocks$.pipe(
            map((marketStocks: Stock[]): Portfolio => {
              const holdings = storageStocks.map((storageStock): Holding => {
                const marketStock = marketStocks.find(
                  (candidate) =>
                    candidate.vendorCode.etm.primary ===
                    storageStock.vendorCode?.etm?.primary,
                );
                const { quantity, investment } = calculateHoldingState(
                  storageStock.transactions,
                );
                const averagePrice = investment / quantity || 0;
                const quote = marketStock?.quote?.nse;
                const totalProfitLossValue = quote
                  ? (quote.price - averagePrice) * quantity
                  : 0;
                const totalProfitLossPercentage =
                  (totalProfitLossValue / investment) * 100 || 0;
                const marketValue = quote ? quote.price * quantity : 0;
                const xirr = calculateHoldingXirr({
                  ...(marketStock ?? storageStock),
                  transactions: storageStock.transactions || [],
                  quantity,
                  marketValue,
                });

                return {
                  ...(marketStock ?? storageStock),
                  details: storageStock.details ?? marketStock?.details,
                  id: storageStock.id || uuid(),
                  transactions: storageStock.transactions || [],
                  pendingCorporateEvents: storageStock.pendingCorporateEvents,
                  lastCorporateSyncAt: storageStock.lastCorporateSyncAt,
                  quantity,
                  averagePrice,
                  investment,
                  marketValue,
                  xirr,
                  totalProfitLoss: quote
                    ? {
                        direction:
                          totalProfitLossValue >= 0
                            ? Direction.UP
                            : Direction.DOWN,
                        percentage: totalProfitLossPercentage,
                        value: totalProfitLossValue,
                      }
                    : undefined,
                };
              });

              let investment = 0;
              let marketValue = 0;
              let dayProfitLossValue = 0;
              let previousMarketValue = 0;
              let dayAdvanceValue = 0;
              let dayDeclineValue = 0;
              let totalAdvanceValue = 0;
              let totalDeclineValue = 0;

              holdings.forEach((holding) => {
                const quantity = holding.quantity || 0;
                const isActive = quantity > 0;
                const quote = holding.quote?.nse;

                if (isActive) {
                  investment += holding.investment || 0;
                }

                if (quote && quantity) {
                  marketValue += quote.price * quantity;
                  dayProfitLossValue += quote.change.value * quantity;
                }

                previousMarketValue +=
                  quote?.close && quantity ? quote.close * quantity : 0;

                if (isActive && quote) {
                  if (quote.change.direction === Direction.UP) {
                    dayAdvanceValue++;
                  } else {
                    dayDeclineValue++;
                  }
                }

                if (isActive && quote && holding.totalProfitLoss) {
                  if (holding.totalProfitLoss.direction === Direction.UP) {
                    totalAdvanceValue++;
                  } else {
                    totalDeclineValue++;
                  }
                }
              });

              const dayProfitLossPercentage =
                (dayProfitLossValue / previousMarketValue) * 100 || 0;
              const totalProfitLossValue = marketValue - investment;
              const totalProfitLossPercentage =
                (totalProfitLossValue / investment) * 100 || 0;
              const dayCount = dayAdvanceValue + dayDeclineValue;
              const totalCount = totalAdvanceValue + totalDeclineValue;
              const dayAdvancePercentage =
                (dayAdvanceValue / dayCount) * 100 || 0;
              const dayDeclinePercentage =
                (dayDeclineValue / dayCount) * 100 || 0;
              const totalAdvancePercentage =
                (totalAdvanceValue / totalCount) * 100 || 0;
              const totalDeclinePercentage =
                (totalDeclineValue / totalCount) * 100 || 0;
              const xirr = calculatePortfolioXirr(holdings);

              return {
                holdings,
                investment,
                marketValue,
                dayProfitLoss: {
                  direction:
                    dayProfitLossValue >= 0 ? Direction.UP : Direction.DOWN,
                  percentage: dayProfitLossPercentage,
                  value: dayProfitLossValue,
                },
                totalProfitLoss: {
                  direction:
                    totalProfitLossValue >= 0 ? Direction.UP : Direction.DOWN,
                  percentage: totalProfitLossPercentage,
                  value: totalProfitLossValue,
                },
                xirr,
                dayAdvance: {
                  percentage: dayAdvancePercentage,
                  value: dayAdvanceValue,
                },
                dayDecline: {
                  percentage: dayDeclinePercentage,
                  value: dayDeclineValue,
                },
                totalAdvance: {
                  percentage: totalAdvancePercentage,
                  value: totalAdvanceValue,
                },
                totalDecline: {
                  percentage: totalDeclinePercentage,
                  value: totalDeclineValue,
                },
              };
            }),
          );
        }),
      )
      .pipe(shareReplay(1));

    this.portfolio$
      .pipe(
        tap((portfolio) => {
          this.enrichMissingDetails(portfolio.holdings);
        }),
      )
      .subscribe();
  }

  private enrichMissingDetails(holdings: Holding[]): void {
    if (this.enriching) {
      return;
    }

    const missing = holdings.filter(
      (h) =>
        h.vendorCode?.etm?.primary &&
        !h.details?.sector?.name &&
        !h.details?.industry?.name &&
        !h.details?.marketCapType,
    );

    if (missing.length === 0) {
      return;
    }

    this.enriching = true;

    from(missing)
      .pipe(
        concatMap((holding) =>
          this.marketService.getStock(holding.vendorCode.etm.primary),
        ),
        tap((stock) => {
          if (
            stock?.scripCode?.isin &&
            (stock?.details?.sector?.name ||
              stock?.details?.industry?.name ||
              stock?.details?.marketCapType)
          ) {
            db.stocks
              .where('scripCode.isin')
              .equals(stock.scripCode.isin)
              .modify({ details: stock.details })
              .catch(() => {
                /* empty - enrichment is best-effort */
              });
          }
        }),
      )
      .subscribe({
        error: () => {
          /* best-effort enrichment, errors are skipped */
        },
        complete: () => {
          this.enriching = false;
        },
      });
  }
}
