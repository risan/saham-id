# Handoff: saham-id (IDX stocks dataset, API, and site)

Last updated: 2026-12-20 15:55 WIB, at the end of the first build session.

## Where things are
- Main checkout: `/home/risan/projects/code/stocks` (branch `main`, only the first commit `ed8d8f8`: briefs and contract).
- **The work is in the worktree** `/home/risan/projects/code/stocks-build`, branch `feat/first-build`
  (commits `7ed6bdf` build, `b46776a` financial reports, then this handoff). Continue there.
- Nothing is pushed. There is no GitHub repo yet, no deploy, and no review.
- Reference project (read-only, never change it): `/home/risan/projects/code/reksadana-id`.

## Read first
1. `.works/idx-stocks/brief.md` — the goal, 18 acceptance criteria (AC1–AC18), and the user's decisions (Q1–Q4).
2. `.works/idx-stocks/roadmap.md` — the 7 pieces, their order, and the conflicts between them.
3. `.works/idx-stocks/contract.md` — the data layout every scraper and the site follow. Change it only on purpose.
4. `.works/idx-stocks/scout-sources.md` and each `work/*/source-notes.md` — what each source answers, and its limits.
5. `.works/idx-stocks/scout-reksadana-id.md` — the patterns copied from reksadana-id.

## Decisions already made (do not ask again)
- Source: IDX's public API on `www.idx.id` first. Yahoo Finance only for years before IDX's history (Q1).
- Scope: all four extra data sets (dividends and splits with adjusted prices, financial reports, index levels,
  shareholders) and the same page set as reksadana-id, in Indonesian (`/`) and English (`/en/`) (Q2, Q3).
- Hosting: `saham.risanb.com`, a public GitHub repo, Cloudflare Workers (Q4). Assumed names: repo `risan/saham-id`,
  Worker `saham-id`. The user connects the Worker and domain in the Cloudflare dashboard.
- Never get past a site's bot block. `www.idx.co.id` answers 403 (Cloudflare) to scripts and is off limits.
  A headless-browser attempt was refused by the safety check. Use plain requests to `www.idx.id` only.
- Yahoo needs the User-Agent `Mozilla/5.0 (X11; Linux x86_64) saham-id-scraper`; a browser-like UA gets 429.
- On 2026-12-20 the user said to skip Codex and DeepSeek for speed, and that review can come later.
  **The `sol` review of this branch is still owed before it merges.**

## State of each piece (roadmap rows)
Each row's `Status` in `roadmap.md` stays `planned` until its PR merges.

| # | Piece | Built | Missing |
|---|---|---|---|
| 1 | price-dataset | `scrapers/idx.js`, `scrapers/lib.js`, tests; `data/idx/stocks.csv` (945 shares), `data/idx/prices/` from 2026-12-01; `data/stock-codes.csv`; `.github/workflows/scrape.yml`; `scripts/home-fetch.sh` | Backfill to IDX's first date (AC2 of the child); the workflow and home script never ran; GitHub-runner test of `www.idx.id` (child AC5) |
| 2 | history-and-corporate-actions | `scrapers/yahoo.js`, tests; Yahoo prices, dividends, splits for 10 codes (BBCA BBRI BMRI TLKM ASII BBNI UNVR ICBP ADRO GOTO) | All other codes; the IDX/Yahoo join on one split basis; adjusted close and returns; showing them on the site and API |
| 3 | site-and-api | Explorer (search, sector and board filters, sort, CSV export), `saham/[code]` page with a close-price chart, API docs, download page, `/api/stocks.json`, `/api/stocks/<code>.json`, `/csv/stocks.csv`, `/stock-codes.json`, Worker (language redirect, old-code 301), `check-dist.js` | Status filter, column choice, ZIP downloads, volume chart, icons, a visual check in a browser; deploy |
| 4 | index-levels-and-compare | `scrapers/indices.js`, tests; 46 indices in `data/indices/` from 2026-11-02 | Backfill from 2020-01-02; index API; compare page |
| 5 | financial-reports | `scrapers/financials.js`, tests; BBCA, BBRI, TLKM from 2025 | All other codes; EPS when IDX prints it scaled; empty quarters; ratios (P/E, P/B, ROE); site and API display |
| 6 | shareholders | `scrapers/shareholders.js`, tests; 5 codes | A real source: IDX's profile lists only the public float ("Masyarakat Non Warkat"), and KSEI answered 404; investor-type split; display |
| 7 | launch-check | — | Runs after 1–6 merge |

## Known issues
- One code has prices but no row in the share list: `GOTOM` (946 price files, 945 shares). Find out what it is
  (likely a second share class or notation) and decide whether the list or the price merge is wrong.
- The API uses camelCase keys (`listedShares`, `subSector`). reksadana-id uses snake_case (`return_1y`, `nav_date`).
  Pick one before anything is published; snake_case matches the reference project.
- The financial-reports agent hand-edited EPS cells in `data/financials/*.csv` (EPS under 1 set to empty) instead
  of rerunning the scraper. Rerun `npm run scrape:financials -- --codes BBCA,BBRI,TLKM --from 2025` and diff.
- Non-bank revenue in financials uses a guessed XBRL concept (`SalesAndRevenue`); check it against a real report.
- Shareholder rows are dated with the fetch day, because IDX gives no publication date.
- `writeFileAtomic` in `scrapers/lib.js` does not create folders; each scraper creates its own.
- Nobody has looked at the pages in a browser yet.

## History depth (probed)
- IDX daily stock summary: rows on 2020-01-02; none on 2019-01-02 or earlier. Index summary: rows on 2020-01-02,
  none on 2019-12-02. Pin the exact first date with a few probes in December 2019.
- A full backfill is about 1,700 daily requests per endpoint. `scrapers/idx.js --backfill` holds days in memory
  before writing, so run it in monthly chunks.

## Commands (run in the worktree)
```sh
npm ci
npm test                       # 46 tests passed at handoff
npm run build                  # passed in the site agent's run (2,855 files); not rerun after the last data commit
npm run scrape:idx             # newest days (capped at 15)
node scrapers/idx.js --backfill --from 2020-01-02 --to 2020-01-31
node scrapers/indices.js --backfill --from 2020-01-02
node scrapers/yahoo.js         # all active codes from data/idx/stocks.csv; --codes A,B to limit
```

## Recommended next steps, in order
1. `sol` review of `feat/first-build` (owed). Fix what it finds.
2. Fix the known issues above (GOTOM, API key casing, rerun financials).
3. Run the backfills (prices and indices from IDX's first date), in chunks, then Yahoo for every code.
4. Create the public repo `risan/saham-id`, push, and run the workflow once by hand. This shows whether
   `www.idx.id` answers GitHub's runners. If it does not, the home script (`scripts/home-fetch.sh`) is the fallback.
5. Ask the user to create the `saham-id` Worker in Cloudflare and connect `saham.risanb.com`.
6. Then the remaining roadmap work: #2 join and adjusted prices, #4 compare page, #5 and #6 display, then #7.
   Rows #2, #4, #5 and #6 edit the same stock page, API record, workflow and README, so build them one at a time.
7. A README in the reksadana-id layout does not exist yet (brief AC17).

## Rules for this repo
- No `Co-Authored-By` or `Claude-Session` trailers in commits (`/home/risan/projects/CLAUDE.md`).
- Scrapers have zero npm dependencies (`fetch` and `node:fs`), as in reksadana-id.
- Every new text goes into both `messages/id.json` and `messages/en.json`; `npm test` checks the keys.
