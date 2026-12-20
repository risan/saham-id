# Index levels and the compare page

Status: ready
Type: feature
Route: bounded-change — one source and one page, both patterned on reksadana-id
Next: draft-plan
Scout: /home/risan/projects/code/stocks/.works/idx-stocks/scout-reksadana-id.md

## Request
The parent's request, for market comparison: index levels (parent Q2) and the compare page (parent Q3)
(`/home/risan/projects/code/stocks/.works/idx-stocks/brief.md`).

## Goal
The dataset holds daily levels of the main IDX indices, and a compare page puts shares and indices on one chart.

## Target
- `/home/risan/projects/code/stocks` — the repo built by price-dataset and site-and-api.
- Pattern to follow: reksadana-id `scrapers/benchmarks.js` (index levels, `date,value`, `benchmarks.json`
  metadata) and `src/pages/[...lang]/compare/` with `src/lib/compare*.js` — `scout-reksadana-id.md` §3, §5, §7.

## Requirements
- R1 — Index levels: daily levels of at least IHSG, LQ45, and IDX30, from IDX where it publishes them, each with its
  source and full available history.
- R2 — Daily update: the daily job keeps the index files current, with the same safe-failure rules as prices.
- R3 — API: a list of indices with their latest level and a per-index series, in the reksadana-id benchmark shape.
- R4 — Compare page: up to several shares and indices on one chart, rebased to the same start, in both languages.

## Must not change
- The price data and the per-share API — `/home/risan/projects/code/stocks/.works/idx-stocks/roadmap.md` #1, #3.

## Acceptance criteria
- [ ] AC1 [R1] — The IHSG file has one row per trading day and matches IDX's level on 2026-12-18.
- [ ] AC2 [R2] — A failed index fetch leaves the stored index files unchanged.
- [ ] AC3 [R3] — `GET /api/indices.json` (or the path chosen in planning) lists every index with its latest level.
- [ ] AC4 [R4] — Comparing BBCA with IHSG over one year shows both lines starting at the same value.

## Out of scope
- Adjusted prices (history-and-corporate-actions); financial reports; shareholders.

## Assumptions
- Needs the data layout from price-dataset and the site from site-and-api —
  `/home/risan/projects/code/stocks/.works/idx-stocks/roadmap.md` #1, #3.
