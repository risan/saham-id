# Saham ID

Stock data, a static API, and a web explorer for shares listed on the Indonesia Stock Exchange (IDX), built with Astro. The production site is live at [saham.datatins.com](https://saham.datatins.com).

The Vue explorer uses TanStack Table for sorting, column visibility and pagination, with 50 rows per page by default. Search matches ticker symbols, company names and industry classifications with Fuse.js. Choose a suggestion to isolate a ticker, or keep typing to filter the grid. A strip shows each sector with its count and median 1-year return; a click filters by it. Buttons filter by board and status. On a phone each stock is a card, and a select above the list sorts it. CSV downloads include every matching row across pages and omit the graphical trend column. On a wider screen, use the trend header to switch between three months and one year.

Astro runs Vite with Vue and Tailwind CSS. Tailwind utilities are scoped to the explorer components and the existing theme supplies colors and typography.

This site, [reksadana-id](https://github.com/risan/reksadana-id) and [fx](https://github.com/risan/fx) have one design. These files are the same in all three, so change them in all three:

- `src/styles/global.css`: colors, type, spacing and controls.
- `src/styles/grid.css`: the explorer, from its sticky toolbar and table head to the cards on a phone.
- `src/lib/use-grid.js`, `src/lib/sparkline-geometry.js` and `src/lib/chart-tools.js`, and `scripts/sitemap.js`.
- `playwright.config.js`, `e2e/fixtures.js` and `e2e/grid.spec.js`: the browser tests that the three have in common.
- `GridIntro.vue`, `StatStrip.vue`, `SegFilter.vue`, `SortPicker.vue`, `GridSelect.vue`, `GridPager.vue`, `SortButton.vue` and `Sparkline.vue` in `src/components`.

`CompareBar.vue` is the same here and in reksadana-id.

## Table of Contents

- [Get the Data](#get-the-data)
- [What's Included](#whats-included)
- [API Reference](#api-reference)
- [Run Locally](#run-locally)
- [Updating the Data](#updating-the-data)
- [Deployment](#deployment)
- [Sources & Credits](#sources--credits)

## Get the Data

Committed CSV and JSON snapshots are stored under `data/`. Start with `data/idx/stocks.csv` for the share registry. Provider terms govern access and reuse of each source's data.

The live site serves the API and ZIP routes described below.

## What's Included

| Folder / File | Contents | Update Schedule |
|---|---|---|
| `data/idx/stocks.csv` | IDX share registry (`code`, name, sector, sub-sector, industry, sub-industry, board, listing date, listed shares, status, delisting date, website) | Daily when authorized source fetching is enabled |
| `data/idx/prices/<CODE>.csv` | IDX daily trading summary (OHLC, previous, change, volume, value, frequency, foreign buy/sell, shares, bid/offer, non-regular) | Daily when authorized source fetching is enabled |
| `data/stock-codes.csv` | Registry of published share codes, mapping renamed or old codes to their current code | Daily when authorized source fetching is enabled |
| `data/yahoo/prices/<CODE>.csv` | Historical daily OHLCV and adjusted close for years before IDX history starts | Daily when authorized source fetching is enabled; Yahoo restricts redistribution |
| `data/corporate-actions/` | Cash dividends (`dividends/<CODE>.csv`) and stock splits (`splits/<CODE>.csv`) from IDX and Yahoo Finance | Daily or weekly when authorized source fetching is enabled |
| `data/indices/` | Daily closing levels for IDX indices (`ihsg`, `lq45`, `idx30`, sector and ESG indices), with metadata in `indices.json` | Daily when authorized source fetching is enabled |
| `data/financials/<CODE>.csv` | Quarterly (YTD cumulative) and annual financial report figures parsed from IDX filings (revenue, net profit, assets, liabilities, equity, EPS) | Saturdays when authorized source fetching is enabled |
| `data/shareholders/<CODE>.csv` | IDX company-profile ownership rows. The sampled large-cap profiles provide aggregate public-float rows rather than named major holders. A new snapshot is stored only when the figures change. IDX provides no publication date, so the CSV date is the day the figures were first fetched. | Sundays and the 1st–10th of each month when authorized source fetching is enabled |
| `data/shareholders/investor-types/<CODE>.csv` | Monthly KSEI scripless share counts by local and foreign investor type; these are aggregate categories, not named holders | Sundays and the 1st–10th of each month when authorized source fetching is enabled |

The [BBCA shareholder CSV](data/shareholders/BBCA.csv) also contains a separate BCA issuer snapshot dated `2026-09-30` from the [BCA 9M26 corporate presentation](https://www.bca.co.id/-/media/Feature/Report/File/Berita-Investor/2026/20261027-9m26-corporate-presentation.pdf), published `2026-10-27`. Its stored source label is `BCA 9M26`. The IDX public-float row in the same CSV uses the day it was first fetched because the IDX profile response has no publication date. This BCA snapshot applies to BBCA only and does not establish named-holder coverage for other shares.

## API Reference

The live site serves these routes at `saham.datatins.com`:

| Endpoint | Description |
|---|---|
| `GET /api/stocks.json` | Summary list of stocks with latest close, adjusted close, 1-year return, market value, and valuation ratios (P/E, P/B, ROE, EPS TTM) |
| `GET /api/stocks/<CODE>.json` | Full stock record: merged price history, dividends, splits, financial reports, ratios, IDX public-float rows, and KSEI investor-type history |
| `GET /api/indices.json` | Metadata, date range, latest level, and 1-year return for IDX indices |
| `GET /api/indices/<id>.json` | Full daily series (`{ date, value }`, oldest first) for an index such as `ihsg`, `lq45`, or `idx30` |
| `GET /csv/stocks.csv` | Stock summary table as CSV |
| `GET /csv/prices/<CODE>.csv` | Merged daily price history for one stock |
| `GET /csv/dividends/<CODE>.csv` | Cash-dividend rows for one stock |
| `GET /csv/splits/<CODE>.csv` | Stock-split rows for one stock |
| `GET /csv/financials/<CODE>.csv` | Financial-report rows for one stock |
| `GET /csv/shareholders/<CODE>.csv` | IDX company-profile ownership rows for one stock |
| `GET /csv/investor-types/<CODE>.csv` | KSEI investor-type history for one stock |
| `GET /download/<archive>.zip` | ZIP archive of a data folder or split archive |
| `GET /stock-codes.json` | Map of old stock codes to current codes for `301` redirects |

**Conventions:** returns and ratios are decimals (`0.05` = 5%), dates are ISO `YYYY-MM-DD`, missing values are `null` or `[]`, and keys use `snake_case`.

`eps_ttm` is the net profit of the last four quarters divided by the listed shares, in the currency of the financial reports, which `eps_currency` names (USD for some companies). `pe_ratio` is the market value divided by that profit; it is `null` for a loss or for reports in another currency than IDR. Stock codes in addresses are upper case, and a lower-case code redirects with a `301`; a CSV address answers directly.

Routes under `/api/`, `/csv/`, and `/stock-codes.json` support `GET`, `HEAD`, and `OPTIONS`. All responses, including errors, include `Access-Control-Allow-Origin: *`. Preflights declare the supported methods and requested headers. `HEAD` responses have no body.

## Run Locally

Supported Node releases match `package.json`: `^22.23.0`, `^24.22.0`, or `^26.12.0`. CI uses Node `24.22.0` from `.node-version`. Scrapers use Node's built-in `fetch` and file APIs without extra scraper dependencies.

```bash
npm ci
npm run dev      # Local dev server at http://localhost:4321
npm run build    # Build the static site and run Cloudflare limit checks
npm test         # Compile i18n messages and run all unit tests
npm run test:e2e # Browser tests of dist/ (Playwright), after a build; once before: npx playwright install chromium
npm run lint     # Check source files with Oxlint
npm run format:check  # Check the formatting of the explorer and the browser tests with Oxfmt
npm run format   # Format explorer files
```

## Updating the Data

GitHub Actions ([`.github/workflows/scrape.yml`](.github/workflows/scrape.yml)) is enabled on a daily schedule at **22:17 UTC (05:17 WIB)**. The repository variable `DATA_FETCH_ENABLED` is set to `true`. Runner connectivity and a manual IDX run have passed. Set the variable to `false` to pause the scheduled scraper.

`scripts/decide-sources.sh` selects sources by schedule. IDX prices, indices, and Yahoo history run daily. Financial reports run on Saturdays. Shareholder and KSEI sources run on Sundays and from the 1st through the 10th of each month. Successful data changes are committed by the workflow.

A scheduled run in which every step succeeds reports to [PagePatrol](https://github.com/risan/pagepatrol), the site owner's own error tracker ([`scripts/report-run.js`](scripts/report-run.js)). When no report comes for 37 hours, PagePatrol sends one email. So one missed or failed day gives an email, and a run that GitHub starts some hours late does not. A run started by hand does not count, but a scheduled run that you start again does.

Every pull request to `main`, and every merge, runs the lint, the format check, the tests, a full build and the browser tests ([`.github/workflows/check.yml`](.github/workflows/check.yml)).

The `scripts/home-fetch.sh` fallback remains available if the hosted runner cannot reach IDX. Schedule it on an authorized home machine with `DATA_FETCH_ENABLED=true`. It fetches IDX prices and indices, saves pending catch-up state until each chunk is written, and stages only IDX data and that state. The script exits if unrelated changes are already staged or its data paths are dirty.

The `npm run scrape:*` commands below make provider requests directly. The GitHub Actions variable does not gate local commands; use them only where the source permits the access method and the intended data use.

```bash
npm run scrape:idx           # IDX master list and recent daily prices
npm run scrape:indices       # IDX market index levels
npm run scrape:yahoo         # Yahoo Finance older history, dividends, and splits
npm run scrape:financials    # IDX inline XBRL financial reports
npm run scrape:shareholders  # IDX company-profile ownership rows and cash dividends
npm run scrape:ksei          # KSEI monthly ownership by investor type
```

KSEI refuses the scraper since the end of December 2026. Download the month's `BalanceposEfek<date>.zip` from [its page](https://web.ksei.co.id/archive_download/holding_composition) in a browser, import it, and commit `data` and `.scrape-state`:

```bash
npm run scrape:ksei -- ~/Downloads/BalanceposEfek20261231.zip
```

### Renamed stock codes

When IDX confirms a code change, update the old row's `current_code` in `data/stock-codes.csv` to the new code and retain the historical data files. This registry update is manual: the scraper adds newly observed codes but does not infer company identity from names. The build resolves chained aliases, combines old and current datasets into the current stock record, prefers current-code rows on overlapping dates, and removes alias rows from the explorer. Old page, JSON, and CSV URLs redirect to the canonical code. Invalid alias cycles fail the build.

## Deployment

The production site is live at `https://saham.datatins.com`. `npm run cf:package` builds `dist/` once, then prepares the versioned prebuilt artifact at `.cloudflare/output/v1`. It rejects an unexpected Worker target or ambiguous custom domain and keeps account IDs out of the artifact.

For a local dry run, the project script checks the `risan` profile, resolves the active zone that owns the Worker domain, and scopes the command to that zone's account. It does not require a hard-coded account ID. Keep `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ZONE_ID` unset.

```bash
npm run cf:package
npm run cf:dry-run
```

To deploy that prepared artifact manually, use the same local checks and run `npm run cf:deploy:local`. The local dry-run and deploy scripts use the project-pinned `cf` CLI with `--profile risan`. Do not store the profile credentials or an account ID in the repository.

To connect Workers Builds, open the Cloudflare dashboard and select the `saham-id` Worker. Go to **Settings → Builds → Connect**, choose GitHub, and authorize access to `risan/saham-id`. Set the production branch to `main`, the build command to `npm run cf:package`, and the deploy command to `npm run cf:deploy:ci`. Run both commands in the same checkout so the deploy wrapper can verify the prepared output. Configure `CLOUDFLARE_ACCOUNT_ID` in the Workers Builds environment for the account that owns the active production zone; keep `CLOUDFLARE_ZONE_ID` unset. The managed token must include Zone Read permission for the ownership preflight. The wrapper requires `WORKERS_CI=1` and `WORKERS_CI_BRANCH=main`, then verifies that the configured account owns the active zone for `saham.datatins.com` before deploying Worker `saham-id` through the project-pinned `./node_modules/.bin/cf deploy --prebuilt --provision=false`. Cloudflare supplies the managed build token. The deploy command uses no personal profile. GitHub Actions CI runs `npm run cf:package` to build and validate the same output without deploying.

`scripts/check-dist.js` fails a build when `dist/` crosses its configured limits: more than 19,000 files, a file larger than 24 MiB, more than 2,000 `_redirects` lines, or missing `404.html` / `en/404.html`.

## Visits

[PagePatrol](https://github.com/risan/pagepatrol), the site owner's own analytics at `patrol.risanb.com`, counts the visits without cookies, and clicks on the buttons with a name in `data-pagepulse-click`. The script tag is in `src/layouts/Base.astro`. PagePatrol accepts visits only from `saham.datatins.com`, and the script does nothing on localhost.

## Error reports

Errors in the browser go to [PagePatrol](https://github.com/risan/pagepatrol), the site owner's own error tracker at `patrol.risanb.com`. This happens only on `saham.datatins.com`, never on localhost or a preview. [`src/lib/errors.js`](src/lib/errors.js) starts it.

A report holds the error and its stack, the page address without the part after `?` or `#`, the browser, the screen and window size, and up to 15 recent steps: pages opened, the kind of control clicked, and failed requests. Quoted text, links, email addresses and numbers are removed from error messages, because they can hold what a visitor typed.

The build makes source maps, so that a report shows the original file and line. A build of `main` in Workers Builds uploads them with the build secret `OOOPS_UPLOAD_TOKEN`, which only production builds may have. Every build then deletes the maps from `dist/`, because they are not public.

Errors of the Worker go there too, from [`src/lib/worker-errors.js`](src/lib/worker-errors.js). Only the live Worker sends them, because `npm run cf:package` gives it a release only in a build of `main` in Workers Builds. After a deploy from your own computer they stop until the next such build.

Do not edit `src/vendor/pagepatrol`. To update it, run `npm run export -- https://patrol.risanb.com /path/to/saham-id/src/vendor/pagepatrol` in the folder `client` of PagePatrol.

## Sources & Credits

This project is independent, not affiliated with IDX or any data provider, and **not financial advice**. Verify figures against official filings before making financial decisions.

| Source | Data |
|---|---|
| [Indonesia Stock Exchange (`www.idx.id`)](https://www.idx.id/) | Share registry, daily trading summaries, indices, financial filings, company-profile ownership rows, and dividends |
| [Yahoo Finance](https://finance.yahoo.com/) | Historical daily prices before IDX history starts, stock splits, and historical dividends |
| [KSEI](https://www.ksei.co.id/) | Monthly scripless equity ownership totals by local and foreign investor type (`BalanceposEfek`) |

### Provider terms and coverage

- [IDX terms of use](https://www.idx.id/id/syarat-penggunaan) prohibit web scraping/crawling and require prior written permission for commercial redistribution. Saham ID has separate project-specific permission for its IDX data use; this permission applies to this project only.
- [Yahoo Finance data guidance](https://help.yahoo.com/kb/account/SLN2310.html) says not to redistribute information provided by Yahoo Finance. Saham ID has separate project-specific permission for its Yahoo data use; this permission does not grant redistribution rights to downstream users.
- KSEI files here contain aggregate investor-type counts, not investor identities. Saham ID has separate project-specific permission for its KSEI data use. Downstream users must confirm their own rights before reusing or redistributing provider data.
- The current IDX profile response provides public-float information for the sampled large-cap shares, not their named major holders. The announcements feed has >1% bulletin records; the latest matching record found was published 2026-06-02, and its PDF was unavailable through `www.idx.id` (503). Current shareholder CSVs therefore do not contain complete major-shareholder disclosure.

Built with [Astro](https://astro.build/), [Paraglide JS](https://inlang.com/m/gerre34r/library-inlang-paraglideJs), [uPlot](https://github.com/leeoniya/uPlot), [fflate](https://github.com/101arrowz/fflate), [Lucide](https://lucide.dev/), and [Fontsource](https://fontsource.org/) (Schibsted Grotesk & Fragment Mono).
