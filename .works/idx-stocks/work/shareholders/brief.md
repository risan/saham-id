# Shareholders and ownership by investor type

Status: ready
Type: feature
Route: bounded-change — one source and one page section; the source is pinned in planning
Next: draft-plan
Scout: /home/risan/projects/code/stocks/.works/idx-stocks/scout-sources.md

## Request
The parent's request, for ownership: shareholder data (parent Q2)
(`/home/risan/projects/code/stocks/.works/idx-stocks/brief.md`).

## Goal
Each share's major shareholders and its ownership by investor type are in the dataset and on its page.

## Target
- `/home/risan/projects/code/stocks` — the repo built by price-dataset and site-and-api.
- Sources: IDX's shareholding data on `www.idx.id` and KSEI, not yet probed (`scout-sources.md`; KSEI answered a 302).

## Requirements
- R1 — Major holders: each share's holders above the published threshold, with name, shares held, and percentage,
  per published date.
- R2 — Investor types: ownership split (local and foreign, by investor type) per published month.
- R3 — Update: each new publication is fetched by the next scheduled run after it appears.
- R4 — Display: the stock page and per-share API record show the latest holders and the investor-type history.

## Edge cases and failures
- A source that blocks plain requests → skipped with a warning; stored data stays.

## Must not change
- The price data and the per-share API fields already published — `/home/risan/projects/code/stocks/.works/idx-stocks/roadmap.md` #1, #3.

## Acceptance criteria
- [ ] AC1 [R1] — BBCA's major holders match the latest official publication.
- [ ] AC2 [R2] — BBCA's investor-type split for the latest month sums to 100%.
- [ ] AC3 [R3] — A publication released after the last run is stored by the next scheduled run.
- [ ] AC4 [R4] — BBCA's page and API record show its holders and investor-type history.

## Out of scope
- Insider trades and daily broker summaries.

## Assumptions
- Needs the master list from price-dataset and the stock page from site-and-api —
  `/home/risan/projects/code/stocks/.works/idx-stocks/roadmap.md` #1, #3.
