import { delay, http, HttpResponse } from 'msw';
import { Constants } from '../constants';
import {
  mockCompanyDetails,
  mockHistory,
  mockIndexConstituents,
  mockIndexDetails,
  mockIndexQuotes,
  mockIntraDay,
  mockSearchResults,
  mockSearchSecondary,
  mockStockPeerChart,
} from './data';
import {
  mockBs,
  mockCf,
  mockIpoCalendar,
  mockIpoDetails,
  mockIpoLinks,
  mockListedIpos,
  mockPnl,
  mockQuarterly,
} from './ipo-data';

export const handlers = [
  http.get(Constants.api.INDEX_BY_IDS, async () => {
    await delay(50);
    return HttpResponse.json(mockIndexQuotes);
  }),

  http.get(Constants.api.STOCK_QUOTE.split('?')[0], async () => {
    await delay(50);
    return HttpResponse.json(mockCompanyDetails);
  }),

  http.get(Constants.api.STOCK_HISTORIC_CHART.split('?')[0], async () => {
    await delay(50);
    return HttpResponse.json(mockHistory);
  }),

  http.get(Constants.api.STOCK_INTRA_DAY_CHART.split('?')[0], async () => {
    await delay(50);
    return HttpResponse.json(mockIntraDay);
  }),

  http.get(Constants.api.STOCK_SEARCH.split('?')[0], async () => {
    await delay(50);
    return HttpResponse.json(mockSearchResults);
  }),

  http.get(Constants.api.STOCK_SEARCH_SECONDARY.split('?')[0], async () => {
    await delay(50);
    return HttpResponse.json(mockSearchSecondary);
  }),

  http.get(Constants.api.INDEX_QUOTE.split('?')[0], async () => {
    await delay(50);
    return HttpResponse.json(mockIndexDetails);
  }),

  http.get(Constants.api.INDEX_CONSTITUENTS.split('?')[0], async () => {
    await delay(50);
    return HttpResponse.json(mockIndexConstituents);
  }),

  http.get(Constants.api.STOCK_HISTORIC_PEER_CHART.split('?')[0], async () => {
    await delay(50);
    return HttpResponse.json(mockStockPeerChart);
  }),

  http.get(Constants.api.STOCK_INTRA_DAY_PEER_CHART.split('?')[0], async () => {
    await delay(50);
    return HttpResponse.json(mockStockPeerChart);
  }),

  http.get(Constants.api.INDEX_HISTORIC_CHART.split('?')[0], async () => {
    await delay(50);
    return HttpResponse.json(mockHistory);
  }),

  http.get(Constants.api.INDEX_INTRA_DAY_CHART.split('?')[0], async () => {
    await delay(50);
    return HttpResponse.json(mockIntraDay);
  }),

  http.get('*/index-byid', async () => {
    await delay(50);
    return HttpResponse.json(mockIndexQuotes);
  }),

  http.get('*/index-summary*', async () => {
    await delay(50);
    return HttpResponse.json(mockIndexDetails);
  }),

  http.get('*/getIndexByIds*', async () => {
    await delay(50);
    return HttpResponse.json(mockIndexConstituents);
  }),

  http.get(Constants.api.IPO_CALENDAR.split('?')[0], async () => {
    await delay(50);
    return HttpResponse.json(mockIpoCalendar);
  }),

  http.get(Constants.api.IPO_DETAILS.split('?')[0], async () => {
    await delay(50);
    return HttpResponse.json(mockIpoDetails);
  }),

  http.get(Constants.api.IPO_DETAILS_ONLY.split('?')[0], async () => {
    await delay(50);
    return HttpResponse.json(mockIpoLinks);
  }),

  http.get(Constants.api.IPO_LISTED.split('?')[0], async () => {
    await delay(50);
    return HttpResponse.json(mockListedIpos);
  }),

  http.get('*/GetProfitAndLossStatementInCurrencyFormat*', async () => {
    await delay(50);
    return HttpResponse.json(mockPnl);
  }),

  http.get('*/GetQuarterlyResultsInCurrencyFormat*', async () => {
    await delay(50);
    return HttpResponse.json(mockQuarterly);
  }),

  http.get('*/GetBalanceSheetInCurrencyFormat*', async () => {
    await delay(50);
    return HttpResponse.json(mockBs);
  }),

  http.get('*/GetCompanyCashFlowInCurrencyFormat*', async () => {
    await delay(50);
    return HttpResponse.json(mockCf);
  }),

  http.get(Constants.api.SCREENER_FIELDS, async () => {
    await delay(50);
    return HttpResponse.json({
      datainfo: {
        screenerCategoryLevelZero: {
          screenerCategoryLevelOne: [
            {
              screenerCategoryLevelTwo: [
                {
                  screenerCategoryFields: [
                    { displayName: 'Market Cap (Rs Cr)' },
                    { displayName: 'Price' },
                    { displayName: 'PE' },
                    { displayName: 'EPS Growth' },
                  ],
                },
              ],
            },
          ],
        },
      },
    });
  }),

  http.post(Constants.api.CORPORATE_DIVIDEND, async () => {
    await delay(50);
    return HttpResponse.json({
      searchresult: [],
      pagesummary: { totalRecords: 0, totalpages: 0, pagesize: 500, pageno: 1 },
    });
  }),

  http.post(Constants.api.CORPORATE_BONUS, async () => {
    await delay(50);
    return HttpResponse.json({
      searchresult: [],
      pagesummary: { totalRecords: 0, totalpages: 0, pagesize: 500, pageno: 1 },
    });
  }),

  http.post(Constants.api.CORPORATE_SPLIT, async () => {
    await delay(50);
    return HttpResponse.json({
      searchresult: [],
      pagesummary: { totalRecords: 0, totalpages: 0, pagesize: 500, pageno: 1 },
    });
  }),

  http.post(Constants.api.CORPORATE_RIGHTS, async () => {
    await delay(50);
    return HttpResponse.json({
      searchresult: [],
      pagesummary: { totalRecords: 0, totalpages: 0, pagesize: 500, pageno: 1 },
    });
  }),

  http.post(Constants.api.SCREENER, async ({ request }) => {
    await delay(50);
    const body = (await request.json()) as {
      pagesize?: number;
      pageno?: number;
      viewId?: number;
      queryCondition?: string;
    };
    const pagesize = body.pagesize ?? 20;
    const pageno = body.pageno ?? 1;
    if (body.viewId === 6916) {
      const ids =
        /In\(([^)]+)\)/
          .exec(body.queryCondition ?? '')?.[1]
          ?.split(',')
          .map((id) => id.trim())
          .filter(Boolean) ?? [];
      return HttpResponse.json({
        totalRecords: ids.length,
        dataList: ids.map((assetId, index) => ({
          assetId,
          assetName: `Stock ${assetId}`,
          assetSymbol: `${assetId}EQ`,
          assetExchangeId: '50',
          data: [
            {
              keyId: 'lastTradedPrice',
              value: `${100 + index}`,
              filterFormatValue: `${100 + index}`,
            },
            {
              keyId: 'closePrice',
              value: `${90 + index}`,
              filterFormatValue: `${90 + index}`,
            },
            {
              keyId: 'volume',
              value: `${1000 + index}`,
              filterFormatValue: `${1000 + index}`,
            },
          ],
        })),
      });
    }
    const totalRecords = 45;
    const start = (pageno - 1) * pagesize;
    const end = Math.min(start + pagesize, totalRecords);
    const dataList = [];
    for (let i = start; i < end; i++) {
      const n = i + 1;
      dataList.push({
        assetId: n === 1 ? 'comp-123' : `screener-${n}`,
        assetName: n === 1 ? 'Reliance Industries Ltd.' : `Screener Stock ${n}`,
        assetSymbol: n === 1 ? 'RELIANCEEQ' : `SCR${n}EQ`,
        assetExchangeId: '50',
        data: [
          { keyId: 'sectorName', value: n % 2 === 0 ? 'Bank' : 'Tech' },
          {
            keyId: 'lastTradedPrice',
            value: `${100 + n}`,
            filterFormatValue: `${100 + n}`,
          },
          {
            keyId: 'closePrice',
            value: `${90 + n}`,
            filterFormatValue: `${90 + n}`,
          },
          {
            keyId: 'volume',
            value: `${1000 + n}`,
            filterFormatValue: `${1000 + n}`,
          },
          {
            keyId: 'marketCap',
            value: `${1000 + n * 10}`,
            filterFormatValue: `${1000 + n * 10}`,
          },
          { keyId: 'pe', value: '20' },
          { keyId: 'Annual_EPS_Growth', value: n % 2 === 0 ? '-5' : '8' },
          { keyId: 'dividendyield', value: '1' },
        ],
      });
    }
    return HttpResponse.json({ totalRecords, dataList });
  }),
];

export const errorHandlers = [
  http.get(Constants.api.INDEX_BY_IDS, async () => {
    await delay(50);
    return HttpResponse.json(
      { message: 'Internal Server Error' },
      { status: 500 },
    );
  }),

  http.get(Constants.api.STOCK_QUOTE.split('?')[0], async () => {
    await delay(50);
    return HttpResponse.json({ message: 'Not Found' }, { status: 404 });
  }),
];

export const noDataHandlers = [
  http.get(Constants.api.STOCK_HISTORIC_CHART.split('?')[0], async () => {
    await delay(50);
    return HttpResponse.json({ ...mockHistory, noData: true, dates: [] });
  }),

  http.get(Constants.api.STOCK_INTRA_DAY_CHART.split('?')[0], async () => {
    await delay(50);
    return HttpResponse.json({ s: 'no_data', data: [] });
  }),
];
