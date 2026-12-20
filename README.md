# Saham ID

Open dataset, static API, and web explorer for stocks listed on the Indonesia Stock Exchange (IDX), built with Astro and updated daily via GitHub Actions.

**Live site:** [saham.risanb.com](https://saham.risanb.com) (Indonesian at `/`, English at `/en/`)

## Table of Contents

- [Get the Data](#get-the-data)
- [What's Included](#whats-included)
- [API Reference](#api-reference)
- [Run Locally](#run-locally)
- [Updating the Data](#updating-the-data)
- [Deployment](#deployment)
- [Sources & Credits](#sources--credits)

## Get the Data

Everything is free to use with no API key or login:

1. **Read directly from this repo** — all raw files are CSV and JSON under `data/`. Start with `data/idx/stocks.csv` for the master list of shares.
2. **Download ZIP archives** — grab per-folder archives at [saham.risanb.com/download/](https://saham.risanb.com/download/) (`/download/<name>.zip`).
3. **Call the read-only API** — static JSON and CSV endpoints with open CORS (`Access-Control-Allow-Origin: *`), documented at [saham.risanb.com/api/](https://saham.risanb.com/api/).

## What's Included

| Folder / File | Contents | Update Schedule |
|---|---|---|
| `data/idx/stocks.csv` | Master list of IDX shares (`code`, name, sector, sub-sector, industry, sub-industry, board, listing date, listed shares, status, delisting date, website) | Daily |
| `data/idx/prices/<CODE>.csv` | Daily IDX trading summary from 2020-01-02 (OHLC, previous, change, volume, value, frequency, foreign buy/sell, shares, bid/offer, non-regular) | Daily |
| `data/stock-codes.csv` | Registry of every published share code, mapping renamed/old codes to their current code | Daily |
| `data/yahoo/prices/<CODE>.csv` | Historical daily OHLCV and `adj_close` from Yahoo Finance for years before IDX's history starts | Daily |
| `data/corporate-actions/` | Cash dividends (`dividends/<CODE>.csv`) and stock splits (`splits/<CODE>.csv`) from Yahoo Finance and IDX profiles | Daily / Weekly |
| `data/indices/` | Daily closing levels for IDX indices (`ihsg`, `lq45`, `idx30`, sector/ESG indices) with metadata in `indices.json` | Daily |
| `data/financials/<CODE>.csv` | Quarterly (YTD cumulative) and annual financial report figures parsed from IDX inline XBRL filings (revenue, net profit, assets, liabilities, equity, EPS) | Weekly (Saturdays) |
| `data/shareholders/<CODE>.csv` | Public float disclosure from IDX company profiles | Weekly (Sundays) / Monthly |
| `data/shareholders/investor-types/<CODE>.csv` | Monthly KSEI scripless share ownership split by Local and Foreign investor category | Weekly (Sundays) / Monthly (1st–10th) |

## API Reference

All endpoints live under `https://saham.risanb.com`:

| Endpoint | Description |
|---|---|
| `GET /api/stocks.json` | Summary list of all stocks with latest close, adjusted close, 1-year return, market value, and valuation ratios (P/E, P/B, ROE, EPS TTM) |
| `GET /api/stocks/<CODE>.json` | Full record for one stock: merged Yahoo+IDX history with split- and dividend-adjusted closes, dividends, splits, financial reports, ratios, shareholders, and KSEI investor types |
| `GET /api/indices.json` | Metadata, date range, latest level, and 1-year return for all IDX market indices |
| `GET /api/indices/<id>.json` | Full daily series (`{ date, value }`, oldest first) for one index such as `ihsg`, `lq45`, or `idx30` |
| `GET /csv/stocks.csv` | Summary table of all stocks as CSV |
| `GET /csv/prices/<CODE>.csv` | Merged daily price history CSV for one stock (served dynamically by the Worker from the stock JSON) |
| `GET /download/<archive>.zip` | Compressed ZIP archives of raw data folders (`idx`, `idx-prices-N`, `yahoo-prices-N`, `corporate-actions`, `indices`, `financials`, `shareholders`) |
| `GET /stock-codes.json` | Map of old stock codes to their current code (used for `301` redirects) |

**Conventions:** returns and ratios are decimals (`0.05` = 5%), dates are ISO `YYYY-MM-DD`, missing values are `null` or `[]`, keys use `snake_case`, and old stock codes redirect (`301`) to the live code.

## Run Locally

Requires **Node.js 22+** (`.node-version` pins Node 24 for CI and deployment). Scrapers have **zero npm dependencies** (`fetch`, `node:fs`, `node:path`, `node:zlib`).

```bash
npm ci
npm run dev      # Local dev server at http://localhost:4321
npm run build    # Build static site to dist/ and run Cloudflare limit checks
npm run preview  # Preview dist/ locally with Cloudflare Wrangler
npm test         # Compile i18n messages and run all unit tests
```

## Updating the Data

GitHub Actions ([`.github/workflows/scrape.yml`](.github/workflows/scrape.yml)) runs automatically every day at **22:17 UTC (05:17 WIB)**. `scripts/decide-sources.sh` picks which scrapers run on a given day and commits any changes to `data/`.

You can also run any scraper locally:

```bash
npm run scrape:idx           # IDX master list and recent daily prices
npm run scrape:indices       # IDX market index levels
npm run scrape:yahoo         # Yahoo Finance older history, dividends, and splits
npm run scrape:financials    # IDX inline XBRL financial reports
npm run scrape:shareholders  # IDX company profile float and cash dividends
npm run scrape:ksei          # KSEI monthly ownership by investor type
```

**Fallback for blocked runners:** if `www.idx.id` refuses GitHub Actions runners, run [`scripts/home-fetch.sh`](scripts/home-fetch.sh) from a home connection to pull, fetch IDX prices and indices, commit, and push.

## Deployment

The site deploys automatically on **Cloudflare Workers Builds** from `main`:

- **Build command:** `npm run build`
- **Deploy command:** `npx wrangler deploy`
- **Config:** [`wrangler.toml`](wrangler.toml) (serves static assets from `dist/`, with a small Worker in `src/worker.js` for locale routing, old-code `301` redirects, and on-demand per-stock price CSVs)

`scripts/check-dist.js` fails the build before deploy if `dist/` exceeds Cloudflare's free-plan limits (19,000 files, 24 MiB per file, 2,000 `_redirects` lines, or missing `404.html` / `en/404.html`).

## Sources & Credits

This project is independent, not affiliated with IDX or any data provider, and **not financial advice**. Always verify figures against official exchange filings before investing.

| Source | Data |
|---|---|
| [Indonesia Stock Exchange (`www.idx.id`)](https://www.idx.id/) | Master list, daily trading summaries, market indices, inline XBRL financial reports, company profile float & cash dividends |
| [Yahoo Finance](https://finance.yahoo.com/) | Historical daily prices prior to 2020-01-02, stock splits, and historical cash dividends |
| [KSEI](https://www.ksei.co.id/) | Monthly scripless equity ownership balance position by local and foreign investor type (`BalanceposEfek`) |

Built with [Astro](https://astro.build/), [Paraglide JS](https://inlang.com/m/gerre34r/library-inlang-paraglideJs), [uPlot](https://github.com/leeoniya/uPlot), [fflate](https://github.com/101arrowz/fflate), [Lucide](https://lucide.dev/), and [Fontsource](https://fontsource.org/) (Schibsted Grotesk & Fragment Mono).
