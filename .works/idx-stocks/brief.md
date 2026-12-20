# IDX stocks: open dataset, static API, and web explorer

Status: ready
Type: feature
Route: initiative — a new project with several workstreams (price pipeline, four extra data sets, daily automation, API, site, deploy)
Next: decompose
Scout: scout-reksadana-id.md, scout-sources.md

## Request
"Checkout @../reksadana-id I want to create someting similar for Indonesia stocks. It needs to be updated at least once a day from a reputable source."

## Goal
A new public project does for shares listed on the Indonesia Stock Exchange (IDX) what reksadana-id does for
mutual funds: an open dataset kept in git, a free read-only static API, and a web explorer at `saham.risanb.com`.
The data comes from IDX's own public API first, and it is refreshed automatically at least once a day.

## Target
- `/home/risan/projects/code/stocks` — empty folder, not yet a git repo; the new project lives here.
- Pattern to follow: `/home/risan/projects/code/reksadana-id` — same stack, conventions, data layout, daily job,
  and deploy (see `scout-reksadana-id.md`). That repo is not changed.

## Acceptance criteria
- [ ] AC1 — Sources: daily prices and company records come from IDX's public API on `www.idx.id`
  (`scout-sources.md`). Every other data set names its source, and IDX is used wherever it publishes the data.
  The README credits each source. [Q1, Q2]
- [ ] AC2 — Master list: the repo holds one list of every share listed on IDX (code, name, sector, sub-sector,
  industry, listing board, listing date, listed shares, status). It matches IDX's own count on the day it runs.
- [ ] AC3 — Daily history: each share has one row per trading day, oldest first (open, high, low, close, volume,
  and, where IDX gives them, previous, value, frequency, foreign buy and sell, listed shares). Rows from IDX's first
  available date come from IDX. Older rows come from Yahoo Finance, back to the share's first trading day there.
  Each row records its source. Prices on both sides of the join use the same basis, so the join shows no jump that
  the market did not make. [Q1]
- [ ] AC4 — Daily update: a scheduled job runs every day, fetches every trading day not yet stored, and commits the
  change. A day with no trading commits nothing and ends green.
- [ ] AC5 — Safe failure: a blocked, failed, or empty answer from any source never deletes or blanks stored data.
  A missed day is filled by the next successful run. A failure shows as a warning or a red run, never as silent
  success.
- [ ] AC6 — Blocked runners: if IDX refuses GitHub's runners, the same fetch runs from the home box (the reksadana-id
  Kontan pattern), and data still lands at least once a day.
- [ ] AC7 — Listing changes: a delisted share keeps its history and page and is marked delisted. A share whose code
  changes keeps one history, and the old code redirects to the new one.
- [ ] AC8 — Static API: JSON and CSV endpoints for the list and for each share (prices and each extra data set),
  with open CORS and the reksadana-id conventions (ISO dates, decimal ratios, `null` or `[]` when missing).
- [ ] AC9 — Site pages: the same set as reksadana-id, adapted to stocks — an explorer table of all shares (search,
  filters, sorting, column choice, CSV export), a page per share with charts, a compare page, API docs, and
  downloads — in Indonesian (at `/`) and English (at `/en/`). [Q3]
- [ ] AC10 — Downloads: the raw data folders can be downloaded as ZIP files.
- [ ] AC11 — Corporate actions: each share's dividends and stock splits are stored, and the site and API offer
  split- and dividend-adjusted prices and returns next to the raw prices. [Q2]
- [ ] AC12 — Financial reports: each share's quarterly and annual results and key ratios (such as revenue, net
  profit, P/E, P/B) are stored and shown on its page. [Q2]
- [ ] AC13 — Index levels: daily levels of the main IDX indices (at least IHSG, LQ45, IDX30) are stored, and a share
  can be compared with them. [Q2]
- [ ] AC14 — Shareholders: each share's major shareholders and ownership by investor type are stored at the
  frequency the source publishes, and shown on its page. [Q2]
- [ ] AC15 — Limits: the build fails before deploy when the output passes Cloudflare's limits (file count, file
  size), as reksadana-id's `scripts/check-dist.js` does.
- [ ] AC16 — Tests: `npm test` passes, and each scraper's parsing is tested against saved source answers.
- [ ] AC17 — README: how to get the data, what is included and how often each part updates, the API reference, how
  to run it locally, sources and credits, and a "not financial advice" disclaimer.
- [ ] AC18 — Live: the code is in a public GitHub repo, and the site is deployed at `saham.risanb.com` on Cloudflare
  Workers and rebuilds after each data commit. [Q4]

## Out of scope
- Intraday or real-time prices; buy or sell signals; user accounts, portfolios, or alerts.
- Instruments other than listed shares: ETFs, warrants, rights, bonds, and derivatives.
- Any change to reksadana-id.
- IDX's paid data feed, while the public API answers.
- Getting past any site's bot protection (for example the Cloudflare block on `www.idx.co.id`): a source that
  blocks plain requests is skipped or fetched from the home box only if it answers plain requests there.

## Assumptions
- The stack and design follow reksadana-id (Astro static site, Node built-in test runner, zero-dependency scrapers,
  Cloudflare Workers, the "nila and soga" design) — evidence: the request says "something similar".
- The daily job runs at the same early-morning time as reksadana-id (05:17 WIB), after the previous day's close —
  evidence: `scout-reksadana-id.md` §4.
- The repo is `risan/saham-id` and the Worker is `saham-id`, mirroring `risan/reksadana-id` — evidence: the chosen
  subdomain `saham`, and the reference repo's naming.
- Connecting the Worker to the repo and the custom domain in the Cloudflare dashboard is a step the user does, as
  for reksadana-id — evidence: `wrangler.toml:1` ("Must match the Worker name you create in the Cloudflare
  dashboard").

## Questions
- Q1 [RESOLVED] — Add older history from Yahoo Finance? — Decision: yes; IDX from its first available date
  (2019–2020), Yahoo Finance for the years before, each row marked with its source (user answer).
- Q2 [RESOLVED] — Which extra data sets in the first version? — Decision: all four — dividends and splits with
  adjusted prices, financial reports and key ratios, index levels, and shareholder data (user answer). Each
  source is confirmed in planning.
- Q3 [RESOLVED] — Which site pages? — Decision: the same set as reksadana-id (user answer).
- Q4 [RESOLVED] — Where, and may I create the public repo and deploy? — Decision: `saham.risanb.com`, a public
  GitHub repo, Cloudflare Workers like reksadana-id (user answer).
