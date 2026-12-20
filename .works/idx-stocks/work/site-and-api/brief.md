# Site and API: explorer, stock pages, API docs, downloads, and deploy

Status: ready
Type: feature
Route: bounded-change — the reksadana-id site pattern applied to the price dataset, one PR
Next: draft-plan
Scout: /home/risan/projects/code/stocks/.works/idx-stocks/scout-reksadana-id.md

## Request
The parent's request, for the site: the same pages as reksadana-id (parent Q3), at `saham.risanb.com` (parent Q4)
(`/home/risan/projects/code/stocks/.works/idx-stocks/brief.md`).

## Goal
Anyone can browse every IDX share, open a page per share with a price chart, read the API docs, download the data,
and call a free static API, at `saham.risanb.com`, in Indonesian and English.

## Target
- `/home/risan/projects/code/stocks` — the repo built by price-dataset.
- Pattern to follow: reksadana-id `src/pages/[...lang]/`, `src/pages/api/`, `src/lib/data.js`, `src/worker.js`,
  `public/_headers`, `wrangler.toml`, `scripts/check-dist.js`, and the "nila and soga" design in
  `.works/ui-redesign/spec.md` — `scout-reksadana-id.md` §1, §5, §6, design summary.

## Requirements
- R1 — Static API: a list endpoint with each share's latest close, change, volume, market value, and 1-year return,
  and a per-share endpoint with its record and full history, plus CSV copies; open CORS; ISO dates, decimal ratios,
  `null` or `[]` when missing.
- R2 — Explorer: a table of all shares with search, filters (sector, board, status), sorting, column choice, and CSV export.
- R3 — Stock page: one page per share with its profile, key figures, and a price and volume chart.
- R4 — API docs and downloads pages; the raw data folders as ZIP files.
- R5 — Languages: Indonesian at `/`, English at `/en/`, every text in both message files.
- R6 — Code changes: a page or API path for an old code returns a 301 to the current code; a delisted share's page
  still works and says it is delisted.
- R7 — Limits: the build fails when the output passes Cloudflare's file-count or file-size limit.
- R8 — Deploy: Cloudflare Workers at `saham.risanb.com`, rebuilt from `main` after each data commit.

## Must not change
- The data layout and registry from price-dataset — `/home/risan/projects/code/stocks/.works/idx-stocks/roadmap.md` #1.

## Acceptance criteria
- [ ] AC1 [R1] — `GET /api/stocks.json` lists every share in the master list; `GET /api/stocks/BBCA.json` holds
  BBCA's history; both send `Access-Control-Allow-Origin: *`.
- [ ] AC2 [R2] — In the explorer, filtering to one sector and sorting by 1-year return shows only that sector in order,
  and CSV export holds the same rows and columns.
- [ ] AC3 [R3] — `/saham/BBCA/` (or the path chosen in planning) shows BBCA's profile and chart.
- [ ] AC4 [R4] — The download page links a ZIP per data folder, and each ZIP opens.
- [ ] AC5 [R5] — Every page exists at `/` and `/en/`; `npm test` fails on a missing or unused message key.
- [ ] AC6 [R6] — A test old code redirects with 301 to its new code, in both languages.
- [ ] AC7 [R7] — `npm run build` fails on an output over the limits.
- [ ] AC8 [R8] — `https://saham.risanb.com/api/stocks.json` answers after a data commit to `main`.

## Out of scope
- The compare page and index levels (index-levels-and-compare); adjusted prices and corporate actions
  (history-and-corporate-actions); financial reports (financial-reports); shareholders (shareholders).

## Assumptions
- Needs the data layout and registry from price-dataset — `/home/risan/projects/code/stocks/.works/idx-stocks/roadmap.md` #1.
- The user creates the Worker and connects the custom domain in the Cloudflare dashboard, as for reksadana-id
  (`wrangler.toml:1` in reksadana-id).
