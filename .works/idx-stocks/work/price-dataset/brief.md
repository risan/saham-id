# Price dataset: IDX master list, daily prices, and the daily job

Status: ready
Type: feature
Route: bounded-change — one new repo scaffold and one source (IDX), following reksadana-id's scraper and workflow pattern
Next: draft-plan
Scout: /home/risan/projects/code/stocks/.works/idx-stocks/scout-reksadana-id.md, /home/risan/projects/code/stocks/.works/idx-stocks/scout-sources.md

## Request
The parent's request, for the data foundation: an open dataset of IDX shares, updated at least once a day from a
reputable source (`/home/risan/projects/code/stocks/.works/idx-stocks/brief.md`).

## Goal
The new repo holds every IDX-listed share and its daily prices from IDX's first available date, and a daily job
keeps them current without ever losing stored data.

## Target
- `/home/risan/projects/code/stocks` — empty; becomes the git repo `risan/saham-id` (public, per parent Q4).
- Pattern to follow: reksadana-id `scrapers/lib.js` (retries, atomic writes, merge by date, pools, 403 stop),
  `scrapers/benchmarks.js` (smallest scraper), `.github/workflows/scrape.yml` and `scripts/decide-sources.sh`
  (daily job, commit loop, job summary), `home-fetcher/` and `scripts/home-fetch.sh` (blocked-runner fallback) —
  `scout-reksadana-id.md` §2, §4.

## Requirements
- R1 — Master list: one list of every share IDX lists, with code, name, sector, sub-sector, industry, listing board,
  listing date, listed shares, and status, from IDX's profile and securities endpoints (`scout-sources.md`).
- R2 — Daily prices: one history per share, one row per trading day, oldest first, with the fields IDX's daily
  summary gives (open, high, low, close, previous, change, volume, value, frequency, foreign buy, foreign sell,
  listed shares, tradable shares, bid, offer, non-regular volume and value), and a source column.
- R3 — Backfill: histories start at IDX's first available date (to be pinned in planning; between 2019-01-02 and
  2020-01-02 per `scout-sources.md`).
- R4 — Daily job: a scheduled GitHub Actions run every day fetches every trading day not yet stored and commits the
  change; a manual run can pick the source.
- R5 — Safe failure: a blocked, failed, or empty answer never deletes or blanks stored data; failures show as a
  warning or a red run.
- R6 — Blocked runners: if `www.idx.id` refuses GitHub's runners, the same fetch runs from the home box with a
  script that pulls, fetches, commits, and pushes, as reksadana-id does for Kontan.
- R7 — Code registry: a registry records every code ever published and its current code, so a delisted share keeps
  its history (marked delisted) and a renamed code maps to its new code.
- R8 — Repo basics: Node built-in tests, zero-dependency scrapers, a README with the data sections (get the data,
  what is included, update schedule, run locally, sources, "not financial advice").

## Interfaces and data
Layout, CSV headers, and the registry format follow reksadana-id's conventions (`scout-reksadana-id.md` §3) and
are this child's contract for every sibling (`/home/risan/projects/code/stocks/.works/idx-stocks/roadmap.md`).

## Edge cases and failures
- Weekend or exchange holiday → IDX answers zero rows → nothing is written, the run ends green.
- IDX answers 403 or HTML instead of JSON → no file changes; the run warns (or fails) and the next run retries.
- A share with no trade that day → stored as IDX gives it (zero volume), never skipped.
- A new listing → added to the master list and gets a history from its first trading day.
- A delisting → the share stays in the list with a delisted status and keeps its history.

## Must not change
- reksadana-id is only read, never changed — parent brief, Out of scope.

## Acceptance criteria
- [ ] AC1 [R1] — The master list's share count equals IDX's `recordsTotal` for the run day, and BBCA's row matches
  IDX's profile (name, sector, board, listing date).
- [ ] AC2 [R2, R3] — BBCA's history has one row per IDX trading day from IDX's first date to the last trading day,
  and its 2026-12-18 row matches IDX (close 5975, volume 187,284,500).
- [ ] AC3 [R4] — A scheduled run on a trading day commits the new day; a run on a holiday commits nothing and is green.
- [ ] AC4 [R5] — Tests show that a 403, an HTML page, or an empty answer leaves every stored file byte-for-byte unchanged.
- [ ] AC5 [R6] — One run on a GitHub runner records whether `www.idx.id` answers; if it does not, the home script
  fetches and pushes a day that the next GitHub run then keeps.
- [ ] AC6 [R7] — A test delisting keeps the share's history and marks it delisted; a test code change maps the old
  code to the new one in the registry.
- [ ] AC7 [R8] — `npm test` passes, with each scraper's parsing tested against saved IDX answers.

## Out of scope
- Yahoo history, dividends, splits, adjusted prices (history-and-corporate-actions); the site, API, and deploy
  (site-and-api); index levels (index-levels-and-compare); financial reports (financial-reports); shareholders
  (shareholders).
