# Older history from Yahoo, dividends and splits, and adjusted prices

Status: ready
Type: feature
Route: bounded-change — one added source and one derived series on top of the price dataset
Next: draft-plan
Scout: /home/risan/projects/code/stocks/.works/idx-stocks/scout-sources.md

## Request
The parent's request, for long histories and correct returns: IDX from its first date, Yahoo Finance before that
(parent Q1), and dividends and splits with adjusted prices (parent Q2)
(`/home/risan/projects/code/stocks/.works/idx-stocks/brief.md`).

## Goal
Each share's history reaches back to its first trading day on Yahoo Finance, and the data offers dividends, splits,
and adjusted prices so long-term returns are correct.

## Target
- `/home/risan/projects/code/stocks` — the repo built by price-dataset.
- Pattern to follow: reksadana-id `scrapers/assets.js` (Yahoo chart API with a custom User-Agent, run daily from
  GitHub runners) — `scout-sources.md`, Yahoo section.

## Requirements
- R1 — Older rows: for each share, rows before IDX's first date come from Yahoo Finance, each marked with Yahoo as
  its source; IDX rows always win on dates both have.
- R2 — Same basis at the join: raw prices on both sides of the IDX/Yahoo join use the same split basis, so the
  series shows no jump at the join that the market did not make.
- R3 — Corporate actions: each share's cash dividends (ex-date, amount) and splits (date, ratio) are stored, with
  their source; IDX is used where it publishes them.
- R4 — Adjusted prices: an adjusted close (splits and dividends) is offered next to the raw close, and returns use it.
- R5 — The site and API show the adjusted series and corporate actions on each share's page and record.

## Edge cases and failures
- Yahoo answers 429 or nothing → stored rows stay; the run warns.
- A share Yahoo does not know → it keeps its IDX-only history, with no error.
- A split inside the IDX range → adjusted prices before it are scaled; raw prices stay as IDX published them.

## Must not change
- IDX rows and their values from price-dataset — `/home/risan/projects/code/stocks/.works/idx-stocks/roadmap.md` #1.

## Acceptance criteria
- [ ] AC1 [R1] — BBCA's history starts on 2004-06-08 with Yahoo rows and switches to IDX rows from IDX's first date.
- [ ] AC2 [R2] — Across BBCA's join day, the day's change is within the high–low range of that day, not a split-sized jump.
- [ ] AC3 [R3] — BBCA shows its 5:1 split on 2021-10-13 and its dividends with ex-dates.
- [ ] AC4 [R4] — BBCA's adjusted close is continuous across the 2021 split, and its 1-year return equals the
  return computed from adjusted closes.
- [ ] AC5 [R5] — BBCA's page and API record show the adjusted series, the split, and the dividends.

## Out of scope
- The master list and IDX prices (price-dataset); the site itself (site-and-api).

## Assumptions
- Needs the data layout and registry from price-dataset and the stock page and per-share API from site-and-api —
  `/home/risan/projects/code/stocks/.works/idx-stocks/roadmap.md` #1, #3.
- Yahoo's terms limit redistribution; the user accepted this source for older years (parent Q1).
