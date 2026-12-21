export const Constants = {
  db: {
    NAME: 'pangu',
  },
  routes: {
    DASHBOARD: 'dashboard',
    PORTFOLIO: 'portfolio',
    STOCKS: 'stocks',
    INDICES: 'indices',
    IPO: 'ipo',
    SCREENER: 'screener',
    WATCH_LIST: 'watch-list',
    SETTINGS: 'settings',
    IMPORT: 'import',
    EXPORT: 'export',
    DELETE: 'delete',
    TRANSACTIONS: 'transactions',
    ABOUT: 'about',
    PRIVACY: 'privacy',
    TERMS: 'terms',
    DISCLAIMER: 'disclaimer',
    GLOSSARY: 'glossary',
  },
  api: {
    INDEX_BY_IDS: 'https://etapi.indiatimes.com/et-screener/index-byid',
    STOCK_SEARCH:
      'https://etsearch.indiatimes.com/etspeeds/etsearchMdata.ep?matchCompanyName=true&ticker=',
    STOCK_SEARCH_SECONDARY:
      'https://appfeeds.moneycontrol.com/jsonapi/search/common?format=json&category=stock&query=',
    STOCK_QUOTE:
      'https://marketservices.indiatimes.com/marketservices/company?outputType=json&companyid=',
    STOCK_LOGO: 'https://etcompanylogos.indiatimes.com/logos/',
    STOCK_HISTORIC_CHART:
      'https://etapi.indiatimes.com/charts/mrkts/history?resolution=1D&countback=0&',
    STOCK_INTRA_DAY_CHART:
      'https://priceapi.moneycontrol.com/techCharts/intra?resolution=1&symbol=',
    INDEX_QUOTE:
      'https://etapi.indiatimes.com/et-screener/index-summary?indexId=',
    INDEX_CONSTITUENTS:
      'https://etmarketsapis.indiatimes.com/ET_Stats/getIndexByIds?pagesize=1000&sortorder=desc&company=true&',
    INDEX_HISTORIC_CHART:
      'https://etapi.indiatimes.com/charts/mrkts/history?resolution=1D&countback=0&',
    INDEX_INTRA_DAY_CHART:
      'https://priceapi.moneycontrol.com/techCharts/intra?resolution=1&symbol=',
    IPO_CALENDAR: 'https://etapi.indiatimes.com/ipo/calendar?calendarKey=',
    IPO_DETAILS: 'https://etapi.indiatimes.com/ipo/ipo-details?companyid=',
    IPO_DETAILS_ONLY:
      'https://etapi.indiatimes.com/ipo/ipo-details-only?companyid=',
    IPO_LISTED:
      'https://etapi.indiatimes.com/ipo/listed-ipos?tabType=all&pageSize=1000',
    IPO_OVERVIEW: 'https://etapi.indiatimes.com/ipo/ipo-overview',
    IPO_DRAFT:
      'https://api.moneycontrol.com/mcapi/v1/ecalendar/get-draft-issues',
    IPO_FINANCIALS: 'https://etmarketsapis.indiatimes.com/etservicestockapps',
    SCREENER_FIELDS:
      'https://screener.indiatimes.com/screener/v2/getScreenerSelectCategoryFieldMapping',
    SCREENER:
      'https://screener.indiatimes.com/screener/v2/screenerByScreenerIdForWeb',
    STOCK_INTRA_DAY_PEER_CHART:
      'https://etapi.indiatimes.com/charts/peercharts?datatype=intraday&scripcodetype=company&exchangeid=50&scripcode=',
    STOCK_HISTORIC_PEER_CHART:
      'https://etapi.indiatimes.com/charts/peercharts?scripcodetype=company&exchangeid=50&',
    CORPORATE_DIVIDEND:
      'https://etmarketsapis.indiatimes.com/ET_Stats/v2/dividendnew',
    CORPORATE_BONUS:
      'https://etmarketsapis.indiatimes.com/ET_Stats/v2/bonusnew',
    CORPORATE_SPLIT:
      'https://etmarketsapis.indiatimes.com/ET_Stats/v2/splitnew',
    CORPORATE_RIGHTS:
      'https://etmarketsapis.indiatimes.com/ET_Stats/v2/rightnew',
  },
  settings: {
    THEME: 'theme',
    COLOR_SCHEME: 'color_scheme',
    REFRESH_INTERVAL: 'refresh_interval',
  },
  placeholders: {
    NO_VALUE: '--',
  },
  configs: {
    defaults: {
      WATCH_LIST_NAME: 'My Watchlist',
      TOAST_DISMISS_TIMEOUT: 3_000, // milliseconds
      SEARCH_DEBOUNCE_TIME: 300, // milliseconds
      MIN_SEARCH_CHARS: 3,
      FLOWBITE_INITIALIZATION_DELAY: 200, // milliseconds
      FORM_ERROR_CLEAR_DELAY: 2_000, // milliseconds
      HTTP_REQUEST_TIMEOUT: 10_000, // milliseconds
      WINDOW_RESIZE_DEBOUNCE_TIME: 500, // milliseconds
      IPO_DRAFT_PAGE_SIZE: 20,
    },
  },
};
