# Scout: reksadana-id

Repo: /home/risan/projects/code/reksadana-id (read-only). Citations are relative to it.

## Repo rules
- No CLAUDE.md or AGENTS.md in the repo (`ls` of root). Only global rules apply: braces always, blank line after a block, no abstraction without a second caller (quoted in `.works/ui-overhaul/spec.md:7-8`, `.works/ui-redesign/spec.md` section 0).
- Specs also say: every new text goes into BOTH `messages/id.json` and `messages/en.json`; `npm test` checks keys match and are used (`.works/ui-overhaul/spec.md:9-11`).
- Commit rule in the redesign spec: no `Co-Authored-By` or `Claude-Session` trailers (`.works/ui-redesign/spec.md` section 0). Matches `/home/risan/projects/CLAUDE.md`.
- Scrapers: "zero npm dependencies except `pdfjs-dist`" (README.md:60). Scrapers use `fetch`, `node:fs` and local `scrapers/lib.js` only. The prospectus job runs `npm ci --ignore-scripts` just for itself (.github/workflows/scrape.yml:171-173).

## Map
- `package.json` — scripts, deps, engines.
- `astro.config.mjs`, `wrangler.toml`, `public/_headers`, `src/worker.js`, `src/middleware.js` — site and deploy.
- `scrapers/*.js` + `scrapers/lib.js` — one scraper per source, each with a `*.test.js` and `scrapers/fixtures/`.
- `scripts/` — `scrape-all.js`, `decide-sources.sh`, `link-funds.js`, `write-redirects.js`, `check-dist.js`, `check-funds.js`, `home-fetch.sh`.
- `.github/workflows/scrape.yml` — the only workflow (daily scrape and commit).
- `home-fetcher/` — Rust binary for sources that block GitHub runners.
- `src/lib/data.js` — build-time data loader. `src/lib/archives.js` — ZIP definitions.
- `src/pages/` — pages and static endpoints. `messages/{id,en}.json` and `project.inlang` — i18n.
- `data/` — 231 MB, 26,316 files. Largest: `data/bareksa` ~139 MB (nav ~99 MB), `data/bibit` ~69 MB (nav ~22 MB), `data/kontan` ~12 MB, `data/ojk` ~12 MB. Size from `du -s`.
- `.works/ui-overhaul/`, `.works/ui-redesign/` — design specs.

## Current behavior
1. Stack
- Node: `package.json` `engines.node >=22`. `.node-version` is `24`; README.md:60 says 22.12+ locally and 24 in CI and deploy.
- ESM (`"type": "module"`). Astro `^7.3.8`, `output: 'static'`, `build: { concurrency: 1 }`, `site: 'https://reksadana.risanb.com'` (astro.config.mjs:19-23).
- i18n: Astro `locales ['id','en']`, default `id`, `prefixDefaultLocale: false` (astro.config.mjs:24-28). So Indonesian is at `/` and English at `/en/`. Paraglide `^2.26.0` via `paraglideVitePlugin`, strategy `['globalVariable','baseLocale']` (astro.config.mjs:31-36). `src/middleware.js` calls `setLocale(context.currentLocale ?? baseLocale)` per page. This works because static pages render one after another. Generated code goes to `src/paraglide` (gitignored? `.gitignore` does not list it, so Unknown).
- Pages use `src/pages/[...lang]/` for both locales. A custom integration moves `en/404/index.html` to `en/404.html` because Cloudflare serves the nearest 404.html (astro.config.mjs:6-17).
- Test runner is Node's built-in: `"test": "node --test scrapers/*.test.js scripts/*.test.js src/*.test.js src/lib/*.test.js"`, with `pretest` compiling paraglide (package.json). Run with `npm test`.
- Build: `"build": "astro build && node scripts/write-redirects.js && node scripts/check-dist.js && node scripts/check-funds.js"`.
- `scripts/check-dist.js` fails the build when:
  - `dist/` has more than 19,000 files (Cloudflare free plan is 20,000) — :5,33-36
  - any file is over 24 MiB (limit 25) — :6,59-62
  - `dist/_redirects` has more than 2,000 lines, with a warning above 1,800 — :8-9,38-49
  - `dist/404.html` or `dist/en/404.html` is missing — :51-57
- `scripts/check-funds.js` is a data-integrity check. It also runs in the scrape workflow after `npm run link`, before any commit (scrape.yml:213-218).
  - It asserts that fund IDs are unique and that every `fund-ids.csv` `current_id` is a live fund, or that an empty one is an excluded record (:13-22).
  - It checks that each source's `data/<source>/funds.csv` and the linked IDs in `data/funds.csv` match one-to-one (:28-37).
  - It then asserts hard-coded regression cases for specific funds (:51-80+). Fund-specific, so do not copy it as is.
- Deps: `uplot`, `fflate`, `@fontsource-variable/schibsted-grotesk`, `@fontsource/fragment-mono`, `@inlang/paraglide-js`, `astro`; dev `pdfjs-dist`, `wrangler` (package.json).

2. Scraper conventions (`scrapers/lib.js`)
- Retries: `withRetries` makes up to 5 attempts (`MAX_ATTEMPTS`), backs off `2**attempt * 1000` ms, and retries only 429, 5xx, and network, timeout or truncation errors. A 4xx `HttpError` is not retried; `error.retryable === false` also stops retries (:4-30).
- `createTextFetcher({headers, timeoutMs, delayMs})` does `fetch` with `AbortSignal.timeout`, throws `HttpError(url,status,...)` on non-OK, and sleeps `delayMs` after every request (:34-54).
- User-Agent is per scraper, not in lib. `'Mozilla/5.0 (X11; Linux x86_64) reksadana-id-scraper'` (scrapers/kontan.js:26, scrapers/benchmarks.js:44). Benchmarks also sends `X-Requested-With: XMLHttpRequest`.
- CSV: `toCsv(header, rows)` quotes cells containing `"`, `,` or newline and ends with `\n` (:64-74). A hand-written `parseCsv` handles quotes, `readCsvRows` skips the header, and `readCsvRecords` returns objects. A missing file gives `[]` (:77-144).
- Atomic write: `writeFileAtomic` writes `file.tmp` then renames (:57-62).
- `mergeRowsByDate(stored, new)` keys on column 0 (the date), lets a new row replace the stored one, never lets an empty new cell erase a stored value, and sorts by date (:146-158).
- `runPool({items, worker, concurrency, label, describeItem})` runs fixed parallel workers, collects failure messages, and logs progress every 100 items (:162-188).
- `reportFailures(failures, attempted)` has a 5% tolerance. At or below it, it prints `::warning::` and exits 0. Above it, `process.exitCode = 1` (:213-233).
- Blocked source (Kontan 403 from GitHub runners):
  - `stopAfterForbidden(worker, limit)` stops taking work after N consecutive 403s (lib.js:190-211). Kontan uses `MAX_FORBIDDEN_IN_A_ROW = 25` (kontan.js:20).
  - `isBlockedByKontan(probeId)` probes one ID and returns true on a 403 (kontan.js:34-46).
  - The workflow comment says the scraper "notices that, warns, and ends green without touching data" (scrape.yml:131-132).
  - The early-stop path in `main` sets `exitCode = 1` (kontan.js:213-216). I did not trace whether the probe path avoids it, so Unknown. Data is safe either way because writes are per file and atomic.
  - Later steps use `if: (success() || failure()) && ...` so one failed source never stops the others (scrape.yml:135 and the steps after it).
  - Commit step runs `if: (success() || failure()) && steps.link.outcome == 'success'`. It commits whatever succeeded, and the failed items are retried next run (scrape.yml:250-253).
- Benchmark scraper failure: any failed series sets `exitCode = 1` (benchmarks.js:109-112). `parseIndexRows` throws if the answer is not authorised or has no index, so empty answers never overwrite data (:64-75,87-89).

3. Data layout (`data/`)
- Folder per source: `bibit/`, `bareksa/`, `kontan/`, `makmur/`, `ojk/monthly`, `managers/`, `benchmarks/`, `macro/`, plus top-level `funds.csv` and `fund-ids.csv`.
- History is one CSV per entity per series, named by source ID: `data/bibit/nav/<ID>.csv` (2,847 files, header `date,nav,nav_adjusted`) and `data/bareksa/aum/<id>.csv` (`date,aum_idr,aum_usd`). Also `bareksa/{nav,aum,units,allocation}/`, `bibit/{aum,dividends,documents,funds,switchables}/`. Bibit per-fund metadata is `data/bibit/funds/<ID>.json`.
- Source lists: `data/<source>/funds.csv`, e.g. bibit header `symbol,name,type,investment_manager,currency,sharia,etf,index,tradeable,status,nav_first_date,nav_date,nav,aum,expense_ratio`.
- Benchmarks: `data/benchmarks/<id>.csv` with header `date,value`, sorted oldest first, plus `benchmarks.json` metadata (id, bilingual name and description, kind, source, publisher, currency, start_date). `ihsg.csv` has 8,990 data rows from 1989-12-28.
- Master list `data/funds.csv` has 4,560 rows, header `id,name,other_names,manager,type,currency,sharia,launch_date,bibit,bareksa,kontan,makmur,ojk`. The source columns hold source IDs, space-separated. It is built by `npm run link` (`scripts/link-funds.js`).
- Name matching between sources: `matchBibitSymbols`, `normalizeName`, `normalizeManager`, `MANAGER_ALIASES` in lib.js, and `scrapers/fund-aliases.json`. A null alias blocks a match and an `EXCLUDED` alias drops a record.
- ID registry `data/fund-ids.csv` has 5,189 rows, header `id,first_published,current_id`. `current_id` is empty when a record is excluded. `scripts/write-redirects.js` and `src/worker.js` turn it into redirects.
- `/fund-ids.json` is served by `src/pages/fund-ids.json.js` (README.md:54).

4. Daily update
- Schedule: `cron: '17 22 * * *'` (22:17 UTC, 05:17 WIB), deliberately not on the hour because GitHub delays top-of-hour runs (scrape.yml:74-77). `workflow_dispatch` takes a `sources` choice. `permissions: contents: write`. Concurrency group `scrape` with `cancel-in-progress: false`. `timeout-minutes: 180`. Uses `actions/checkout@v7` and `actions/setup-node@v7` with `node-version-file: .node-version`.
- `scripts/decide-sources.sh [requested] [date]` prints `name=true|false` lines that the workflow appends to `$GITHUB_OUTPUT`. It takes the run day as now minus 12 hours, so a run delayed past midnight still counts as the previous evening (:10-12). Empty request, by day:
  - every day: bibit, bareksa_profiles, benchmarks, assets, macro (:47-51)
  - day of month 8-15: ojk (:54)
  - Saturday (weekday 6): makmur and bareksa_nav_all, plus kontan_full on day 7 or earlier, otherwise kontan. Other days: bareksa_nav (:58-70)
  - day 1: bareksa (:72)
  - Sunday (weekday 7): prospectus (:78)
- Commit step: if `git status --porcelain data` is empty it prints "No data changes." and exits 0. Otherwise it sets the github-actions[bot] identity, runs `git add data`, commits `Update data $(date -u +%F)`, then retries `git pull --rebase origin $GITHUB_REF_NAME && git push` 3 times with `10*attempt` s sleep (scrape.yml:252-271). A job summary table lists each source's outcome and changed-file count (:222-248).
- Home fetcher: `home-fetcher/` is a static Rust binary (musl, ureq, rustls, csv, serde_json, regex, chrono) for Kontan (403 on GitHub) and OJK (no answer). It writes only raw `data/kontan` and `data/ojk`, because the link step stays on the GitHub runner (home-fetcher/README.md:1-5). `scripts/home-fetch.sh` runs `git pull --rebase`, runs `/usr/local/bin/reksadana-fetch`, commits `data/kontan data/ojk` as "Update Kontan and OJK data <date> from home", and pushes with 3 retries. It is run on a schedule from a home box, but no cron definition is in the repo, so how it is scheduled is Unknown. README.md:91-92 calls it a manual task.

5. Site
- Pages: `src/pages/[...lang]/index.astro` (explorer, home), `funds/[id].astro` (fund detail), `compare/index.astro`, `api/index.astro` (API docs), `download/index.astro`, `404.astro`. Non-localised endpoints: `api/funds.json.js`, `api/funds/[id].json.js`, `api/types.json.js`, `api/benchmarks.json.js`, `api/benchmarks/[id].json.js`, `csv/funds.csv.js`, `download/[archive].zip.js`, `fund-ids.json.js`, `explorer.json.js`.
- Data reaches pages at build time: `src/lib/data.js` uses `readFileSync`/`existsSync` on `path.resolve('data')` from endpoint and page code, with its own `parseCsv` (data.js:1-60).
- `/api/funds.json` returns `listFunds()` fields plus `active, nav, nav_date, aum, aum_date, return_1y` (src/pages/api/funds.json.js). `/api/funds/<id>.json` returns the record plus `benchmarks` and `history: { nav, aum, dividend_events }`, one static path per `listFundIds()` (src/pages/api/funds/[id].json.js).
- `/explorer.json` is an internal compact encoding for the table (`encodeSummaries`/`decodeSummaries`) and is "not part of the public API" (src/pages/explorer.json.js).
- Conventions: returns are decimals, dates are ISO, missing values are `null` or `[]` (README.md:56).
- Downloads: `src/lib/archives.js` `listArchives()` builds one ZIP per source folder (`bibit`, `kontan`, `makmur`, `managers`, `ojk`, `benchmarks`, `macro`, `bareksa`, plus split `bareksa-nav-N` parts) with `fflate` (archives.js:83-114). Served as `/download/<name>.zip`.
- CSVs: `/csv/funds.csv` is static. `/csv/nav/<id>.csv` and `/csv/aum/<id>.csv` are made by the Worker from the fund JSON, to stay under the file-count limit (worker.js:1-8).
- Charts: uPlot (`import uPlot from 'uplot'` in src/lib/fund-charts.js:1-2). Sparklines are inline SVG (explorer-columns.js).
- Explorer: modules `explorer.js`, `explorer-columns.js` (column keys and sorting), `explorer-render.js`, `explorer-csv.js` (`buildCsv(funds, columnKeys)`), `explorer-preferences.js` (localStorage keys `explorer-columns` and `explorer-density`, density `comfortable|compact`, every access wrapped in try/catch). The redesign spec lists search, filters, URL state, columns, presets, CSV, compare tray, theme toggle, language switch, popovers, sticky section nav, share, referral copy (`.works/ui-redesign/spec.md` section 0). Filter implementation details beyond that: Unknown (tests in `src/lib/explorer-filters.test.js`).

6. Cloudflare deploy
- `wrangler.toml`: `name = "reksadana-id"`, `main = "src/worker.js"`, `compatibility_date = "2026-10-01"`, `[assets] directory "./dist"`, `binding "ASSETS"`, `not_found_handling = "404-page"`, `run_worker_first = ["/", "/funds/*", "/en/funds/*", "/csv/nav/*", "/csv/aum/*"]`, and an empty `[previews]` block that Workers Builds needs.
- Worker (src/worker.js:1-8): (1) a first visit to `/` from outside Indonesia (`request.cf.country !== 'ID'`) gets a 302 to `/en/`, unless the `lang` cookie says otherwise or the User-Agent is a crawler (`CRAWLER_USER_AGENT`), with `Vary: Cookie`. (2) A missing fund page checks `/fund-ids.json` and returns a 301 to the current fund in the same language. (3) It builds the per-fund CSVs on the fly from `/api/funds/<id>.json`.
- `public/_headers`: `/api/*`, `/csv/*`, `/download/*` get `Access-Control-Allow-Origin: *` and `Cache-Control: public, max-age=3600`. `/_astro/*` gets `max-age=31536000, immutable`. Worker CSV responses repeat the same headers (worker.js:14-18) because static headers do not apply there.
- Deploy (README.md:97-101): Cloudflare Workers Builds from `main`, build `npm run build`, deploy `npx wrangler deploy`. A data commit to main triggers the rebuild. The repo has no deploy workflow, so this is the mechanism (inferred from README, not from a config file).

7. Benchmarks and IDX data
- `scrapers/benchmarks.js:4` endpoint: `https://www.bareksa.com/ajax/mutualfund/nav/product_index/` (a fund-NAV AJAX route reused for indices), query `id=131` (filler fund), `sid=<sector_code>`, `mfid=<product type>`, `cperiod=1y`, `startdate`, `enddate` (:31-35). IDX series: `ihsg`=COMPOSITE, `lq45`, `jii`, `idx30`, `issi`, `sri-kehati` (:16-22). Plus four Bareksa category indices (:23-26).
- Limits: without login Bareksa serves only the last 1 year, so a daily run keeps the files complete and the full history "was seeded by hand" (:13-15). Concurrency 2, 500 ms delay, 90 s timeout. Weekend rows from stock indices are dropped as placeholders (:60-62,79). Rows are merged by date (:91).
- Only index levels are fetched (`date,value`). No per-company data, no OHLC or volume.
- Other IDX or stock mentions: `src/lib/benchmarks.js`, `src/lib/fund-types.js`, `src/lib/compare-page.js`, `src/lib/fund-charts.js`, `src/lib/data.js`, `scrapers/bareksa.js`, `scrapers/prospectus*.js`. Fund-level uses (suggested benchmarks, holdings); not examined in depth. `scrapers/assets.js` fetches COMEX gold from Yahoo Finance and BTC/ETH from Coinbase (README.md:115-116), so Yahoo is already a used source (what `assets.js` fetches for Yahoo, the chart endpoint and its limits: Unknown).

8. README conventions
- Structure (README.md): H1 name, one-line description, bold **Live site** line, Table of Contents, then "Get the Data" (3 routes: repo files, ZIP, API), "What's Included" (table Folder/File, Contents, Update Schedule), "API Reference" (endpoint table plus Conventions line), "Run Locally", "Updating the Data" (per-scraper commands, Manual tasks), "Deployment", "Sources & Credits" (disclaimer, sources table, built-with line).
- Disclaimer (README.md:105): "independent, not affiliated with any data provider, and **not financial advice**". Referral codes configured in `src/lib/referrals.js`.
- Domain `reksadana.risanb.com` (astro.config.mjs:20, README.md:5). The Worker name must match the Cloudflare dashboard (wrangler.toml:1).

## Pattern
- `scrapers/lib.js` — copy the helpers as is (`withRetries`, `createTextFetcher`, `writeFileAtomic`, `toCsv`, `readCsv*`, `mergeRowsByDate`, `runPool`, `stopAfterForbidden`, `reportFailures`). Strip the fund-name matching section (:260-379).
- `scrapers/benchmarks.js` — smallest scraper template: a `SERIES` list, `buildUrl`, `parseIndexRows` that throws on bad shape, `updateSeries` doing read, merge, atomic write, `runPool`, and `if (process.argv[1] === import.meta.filename) await main()` so tests can import it (:98-117).
- `scripts/decide-sources.sh` + `scripts/decide-sources.test.js` — one cron, date-driven source choice, `workflow_dispatch` override.
- `.github/workflows/scrape.yml` — `(success() || failure())` chaining, job summary, commit and rebase-push retry loop, concurrency group.
- `src/pages/api/**/*.json.js` — static JSON endpoints using `getStaticPaths` and `Response.json`.
- `public/_headers` + `wrangler.toml` `run_worker_first` — only dynamic routes hit the Worker.
- `scripts/check-dist.js` — Cloudflare limit guard (19,000 files, 24 MiB, 2,000 redirects).
- Design: see .works summaries below.

## Tests
- Framework: Node built-in test runner (`node --test`), per package.json `test`.
- Command: `npm test` (runs `pretest` paraglide compile, then `node --test scrapers/*.test.js scripts/*.test.js src/*.test.js src/lib/*.test.js`). Build: `npm run build`. Not run, since the task did not ask.
- Closest test: `scrapers/benchmarks.test.js` — covers `parseIndexRows` for the IDX index scraper (`scrapers/fixtures/` holds saved responses). Also `scrapers/lib.test.js` for the helpers and `scripts/decide-sources.test.js` for the day schedule. Contents not opened, so what each asserts is Unknown.

## Contracts
- `data/funds.csv` and `data/fund-ids.csv` headers (above) are consumed by `data.js`, `check-funds.js`, `write-redirects.js` and the Worker.
- `data/benchmarks/<id>.csv` is `date,value` and `benchmarks.json` has a bilingual name and description (above).
- `/api/benchmarks.json` and `/api/benchmarks/<id>.json` are `{ date, value }` oldest first (README.md:52-53). Likely the closest shape for a stock price series.
- Workflow `sources` input choices and `decide-sources.sh` output names must stay in step (scrape.yml:80-97 and decide-sources.sh:4-5,88).
- `localStorage` keys `explorer-columns`, `explorer-density`, `theme` (the last from the overhaul spec), and cookie `lang=id|en` read by the Worker.

## Must not change
- This is the reference repo; the stocks project must not modify it. Pins on its behavior, for mirroring:
  - Cloudflare limits (20,000 files, 25 MiB per file, 2,000 redirects) are enforced by `scripts/check-dist.js`. A per-company page plus an API JSON per ticker, in two locales, can approach 19,000 files fast. IDX has roughly 900 tickers (my knowledge, not from the repo), so about 900 x (2 pages + 1 JSON) is fine. This is why reksadana-id moved per-fund CSVs into the Worker (worker.js:1-8).
  - Scrapers never partially write (atomic) and never erase stored values with blanks (`mergeRowsByDate`).

## Open decisions
- Data source for IDX stocks. The repo's only IDX data is index levels from Bareksa (1-year window unauthenticated). It has no per-company source. The repo does not choose a "reputable" source.
- Whether a blocked source needs a home fetcher. reksadana-id needed one for Kontan and OJK. Whether the chosen IDX source blocks GitHub runners is Unknown until tested.
- Stocks domain, Worker name and Cloudflare project. The repo ties them to reksadana.risanb.com.
- Whether to split history into per-ticker CSVs (as `data/bibit/nav/<ID>.csv`) or keep fewer, larger files. The repo does not decide this for prices. Repo size grew to 231 MB for about 4,500 funds.
- Locales. Reksadana-id has `id` (default, unprefixed) and `en`. Whether stocks does the same is not settled.
- Referrals are specific to reksadana-id, so whether to carry them over is undecided.
- How `home-fetch.sh` is scheduled on the home box is not in the repo.

## Design system summaries (.works)
- `.works/ui-overhaul/spec.md` (first design): "deep batik indigo" brand with turmeric gold second color on warm ivory paper. Light `--paper #f7f5ef`, `--accent #2440a8`, `--gold #b97a12`, with dark tokens (`--paper #0e1116`) (:13-40). Plus Jakarta Sans Variable and tabular numbers. Theme toggle System/Light/Dark stored in `localStorage` `theme`, `data-theme` set by an inline `<head>` script. Per-fund-type colors. Token-only CSS.
- `.works/ui-redesign/spec.md` (current, supersedes it): the owner called the first design "AI slop" and asked for compact, dense, with character, small radii and no big margins (:1-12). Fonts: Schibsted Grotesk Variable for all UI and numbers (body 14px, tables 13px, tnum) and Fragment Mono 400 for IDs, codes and API paths (section 1.1). Palette "nila and soga": `--paper #f3f1ec` / dark `#121315`, `--ink #1b1a17`, `--accent` nila `#2e3a8c` / dark `#a3abf0`, `--accent-wash #e6e7f2` (:84-95). Chips 28px tall, 2px radius. Explorer rows about 44px. Sticky section nav 36px. Lucide icons via `src/lib/icons.js`. Dense scannable tables, restrained charts. This matches package.json deps (Schibsted Grotesk, Fragment Mono).
