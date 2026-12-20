# Financial reports and key ratios

Status: ready
Type: feature
Route: bounded-change — one source and one page section; the source format is pinned in planning (reroute if it is PDF-only)
Next: draft-plan
Scout: /home/risan/projects/code/stocks/.works/idx-stocks/scout-sources.md

## Request
The parent's request, for fundamentals: financial reports and key ratios (parent Q2)
(`/home/risan/projects/code/stocks/.works/idx-stocks/brief.md`).

## Goal
Each share's quarterly and annual results and key ratios are in the dataset and on its page.

## Target
- `/home/risan/projects/code/stocks` — the repo built by price-dataset and site-and-api.
- Source: IDX's listed-company financial report pages on `www.idx.id`, not yet probed (`scout-sources.md`).

## Requirements
- R1 — Results: for each share and period (quarter, year), revenue, net profit, total assets, total equity, and
  total liabilities, with the period end date, the report's publish date, and a link to the source document.
- R2 — Ratios: P/E, P/B, ROE, and EPS, computed from the stored results and the close on each day or period end.
- R3 — Update: new reports are fetched on a schedule that catches each filing within a week.
- R4 — Display: the stock page and per-share API record show the results and ratios.

## Edge cases and failures
- A report in a currency other than rupiah → stored with its currency; ratios use the same currency for price.
- A restated report → the newer figures replace the older ones for that period.
- A source that blocks plain requests → skipped with a warning; stored data stays.

## Must not change
- The price data and the per-share API fields already published — `/home/risan/projects/code/stocks/.works/idx-stocks/roadmap.md` #1, #3.

## Acceptance criteria
- [ ] AC1 [R1] — BBCA's latest annual results match its published report.
- [ ] AC2 [R2] — BBCA's P/E on a chosen day equals that day's close over its trailing 12-month EPS.
- [ ] AC3 [R3] — A report published after the last run is stored by the next scheduled run.
- [ ] AC4 [R4] — BBCA's page and API record show its results and ratios.

## Out of scope
- Full financial statements line by line; analyst estimates.

## Assumptions
- Needs the master list from price-dataset and the stock page from site-and-api —
  `/home/risan/projects/code/stocks/.works/idx-stocks/roadmap.md` #1, #3.
