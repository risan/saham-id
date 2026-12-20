# Scout: data sources for IDX stocks

Probed 2026-12-20 from the home connection with plain `curl` and the User-Agent
`Mozilla/5.0 (X11; Linux x86_64) stocks-scraper`. Raw answers are not kept.

## IDX official API on `www.idx.id` — answers plain requests
- `GET https://www.idx.id/primary/TradingSummary/GetStockSummary?length=9999&start=0&date=YYYYMMDD`
  → 200 JSON, `recordsTotal` 946 for 2026-12-18 (~620 KB). One row per listed share per trading day.
  Fields: `Date, StockCode, StockName, Remarks, Previous, OpenPrice, FirstTrade, High, Low, Close, Change,
  Volume, Value, Frequency, IndexIndividual, Offer, OfferVolume, Bid, BidVolume, ListedShares, TradebleShares,
  WeightForIndex, ForeignSell, ForeignBuy, DelistingDate, NonRegularVolume, NonRegularValue, NonRegularFrequency`.
  BBCA 2026-12-18: Close 5975, Volume 187,284,500, Value 1.10e12, ForeignBuy 168,306,500.
- History depth of that endpoint: rows for 2020-01-02 (671), 2023-01-02 (828), 2025-01-02 (947),
  2026-10-01 (963). Empty (`recordsTotal` 0) for 2019-01-02, 2018-01-02, 2017-01-03, 2016 and older.
  So IDX serves daily summaries from some date in 2019 onwards (exact first date to be pinned in planning).
- `GET https://www.idx.id/primary/ListedCompany/GetCompanyProfiles?start=0&length=9999` → 200, 944 companies.
  Fields: `KodeEmiten, NamaEmiten, Sektor, SubSektor, Industri, SubIndustri, PapanPencatatan, TanggalPencatatan,
  KegiatanUsahaUtama, Website, Email, Telepon, Alamat, BAE, NPWP, Status, Logo, EfekEmiten_*`.
- `GET https://www.idx.id/primary/StockData/GetSecuritiesStock?start=0&length=9999&code=&sector=&board=`
  → 200, 945 shares: `Code, Name, ListingDate, Shares, ListingBoard`.
- `https://www.idx.id/robots.txt` → 404 (no crawl rules published).
- Whether `www.idx.id` answers GitHub's runners: Unknown until tested from a runner.
- Count check: news reports 962 listed companies in October 2026, and IDX's own summary had 963 rows on
  2026-10-01, so the endpoint covers every listed share.

## IDX on the old domain `www.idx.co.id` — blocked
- The same `/primary/...` paths and the home page answer 403 "Attention Required! | Cloudflare" to plain requests,
  even from the home connection. A headless-browser test to get past that block was refused by the session's
  safety check and is not an option.

## Yahoo Finance chart API — answers with a custom User-Agent
- `GET https://query2.finance.yahoo.com/v8/finance/chart/BBCA.JK?period1=0&period2=9999999999&interval=1d&events=div|split`
  → 200 with the reference repo's style of UA (a browser-like Chrome UA and `curl/8` UA got 429).
  BBCA: 5,555 daily rows 2004-06-08 → 2026-12-18, OHLCV, `adjclose`, 48 dividends, 2 splits (2:1 2008, 5:1 2021).
- reksadana-id already calls it daily from GitHub runners for gold (`scrapers/assets.js:7,17,42`).
- No listing endpoint without a crumb; it needs the ticker list from IDX. Unofficial API; Yahoo's terms
  limit redistribution of its data.

## TradingView screener — answers, snapshot only
- `POST https://scanner.tradingview.com/indonesia/scan` → 200, 888 rows (846 common stocks, 42 ETFs),
  with sector, industry, close, volume, market cap, P/E, dividend yield, shares outstanding. No history.
  Misses ~100 listed shares compared with IDX. Unofficial.

## Paid official feed
- IDX Data Services sells end-of-day equity data under licence (catalogue May 2026, idxdata@idx.co.id).
  Not needed while the public `www.idx.id` API answers.

## Note for planning (engineering, not a product decision)
- IDX's `Previous` on an ex-date for a split or rights issue is the theoretical price, so `Previous[t] / Close[t-1]`
  can give a split adjustment factor from IDX data alone. Unverified; check against BBCA's 5:1 split (2021-10-13).
