import { Injectable } from '@angular/core';

import {
  CompanyDetails,
  SearchResultSecondary,
} from '../../adapters/market.adapter';
import { Constants } from '../../constants';
import { db } from '../../db/app.db';
import { Holding } from '../../models/portfolio';

/**
 * Backfills missing scrip codes (ISIN/NSE/BSE) for holdings created
 * before those fields existed in the schema. Extracted from the Dexie
 * `on('ready')` hook: migrations must stay pure/local, so network
 * backfills live here and run explicitly at app startup instead.
 */
@Injectable({ providedIn: 'root' })
export class StockCodesBackfillService {
  public async backfillMissingCodes(): Promise<void> {
    const allStocks = await db.stocks.toArray();
    const pendingStocks = allStocks.filter((stock) => !stock.scripCode?.isin);
    if (pendingStocks.length === 0) return;

    const updatedStocks = await Promise.all(
      pendingStocks.map((stock) => this.backfillStock(stock)),
    );

    await db.stocks.bulkPut(updatedStocks);
  }

  private async backfillStock(stock: Holding): Promise<Holding> {
    try {
      const res = await fetch(
        Constants.api.STOCK_QUOTE + stock.vendorCode.etm.primary,
      );

      if (res.ok) {
        const companyDetails: CompanyDetails = await res.json();

        const nseScripCode = companyDetails.nseScripCode
          ? companyDetails.nseScripCode.toUpperCase().endsWith('EQ')
            ? companyDetails.nseScripCode.slice(0, -2)
            : companyDetails.nseScripCode
          : '';

        const resSecondary = await fetch(
          Constants.api.STOCK_SEARCH_SECONDARY +
            (nseScripCode || companyDetails.bseScripCode || ''),
        );

        let companyDetailsSecondary;
        if (resSecondary.ok) {
          const { result }: SearchResultSecondary = await resSecondary.json();

          if (result.length > 0) {
            companyDetailsSecondary = result.find(
              (stockDetails) =>
                (stockDetails.isinid &&
                  stockDetails.isinid === companyDetails.isinCode) ||
                (stockDetails.nseid && stockDetails.nseid === nseScripCode) ||
                (stockDetails.bseid &&
                  stockDetails.bseid === companyDetails.bseScripCode),
            );
          }
        }

        return {
          ...stock,
          scripCode: {
            isin: companyDetails.isinCode || '',
            nse: nseScripCode,
            bse: companyDetails.bseScripCode || '',
          },
          vendorCode: {
            etm: {
              primary: companyDetails.companyId,
              chart:
                (companyDetails.nseScripCode && companyDetails.nse
                  ? companyDetails.nse.symbol
                  : companyDetails.bse?.symbol) || '',
            },
            mc: {
              primary: companyDetailsSecondary?.id || '',
            },
          },
        };
      }
    } catch {
      // skip silently
    }
    return stock;
  }
}
