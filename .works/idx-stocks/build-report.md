# IDX stocks — build

Status: complete
Contract: .works/idx-stocks/brief.md (initial AC10/AC15 slice; caller-directed AC8 and domain follow-up)
Branch: feat/first-build in /home/risan/projects/code/stocks-build — base main @ ed8d8f8b2c712e9a4eb3d96b1a83944bc705c14c
Builder: Codex
Tests: `npm run build` → 1,992 pages; `dist/` has 3,068 files (limit 19,000), 0 redirects (limit 2,000), and no file over 24 MiB; all 11 ZIP archives passed `unzip -t`. Final `npm test` is delegated to independent QA and was not run here.

## Final build figures

- Astro pages: 1,992 total; 991 Indonesian stock detail pages and 991 English stock detail pages.
- Stock API: 991 stocks; 991 per-stock JSON files. Indices API: 57 indices.
- Source files: 991 IDX price CSVs, 918 Yahoo price CSVs, 915 financial CSVs, 945 shareholder CSVs, and 57 index CSVs.
- Static output: 3,068 files; `_redirects` has 0 entries; largest file is `dist/download/idx-prices-1.zip` at 13,207,622 bytes (24 MiB per-file guard).
- Archives: 11 ZIPs, 5,726 entries, 68,779,716 bytes total; 11/11 passed `unzip -t`. Largest archive is `idx-prices-1.zip` at 13,207,622 bytes.

| ZIP | Bytes | Entries | Integrity |
|---|---:|---:|---|
| `corporate-actions.zip` | 236,162 | 889 | pass |
| `financials.zip` | 673,874 | 915 | pass |
| `idx-prices-1.zip` | 13,207,622 | 354 | pass |
| `idx-prices-2.zip` | 12,808,924 | 373 | pass |
| `idx-prices-3.zip` | 9,273,096 | 264 | pass |
| `idx.zip` | 42,799 | 2 | pass |
| `indices.zip` | 470,939 | 58 | pass |
| `shareholders.zip` | 799,158 | 1,953 | pass |
| `yahoo-prices-1.zip` | 11,777,131 | 332 | pass |
| `yahoo-prices-2.zip` | 12,041,828 | 369 | pass |
| `yahoo-prices-3.zip` | 7,448,183 | 217 | pass |

## Previous checks

- Handoff recorded `npm test` → 46 passed before later commits; it was not rerun for this final build.
- Earlier focused Worker tests → 15 passed.
- Earlier local Wrangler smoke → 8 routes returned 200 with CORS.
- Earlier Wrangler `deploy --dry-run` → passed without upload. A later dry-run after the Custom Domain config also passed.

## Steps

- S1 — 7ed6bdf — Build first version: IDX prices, Yahoo history, indices, shareholders, site, and API.
- S2 — b46776a — Add financial reports scraper for BBCA, BBRI, and TLKM.
- S3 — 4c98886 — Add handoff for the next session.
- S4 — 151fbde — Fix scraper bugs, add KSEI investor-type scraper, and improve financial EPS parsing.
- S5 — 14e569e — Add merged adjusted history, ratios, archives, compare page, and full API/site.
- S6 — a0d0398 — Preserve IDX, Yahoo, KSEI, and financial backfills with BBCA join coverage.
- S7 — 4737b54 — Serve per-stock CSV datasets and resolve renamed codes before static assets.
- S8 — dcc2e3a — Restore raw Yahoo prices and volume using splits after each trading date.
- S9 — 12346be — Document additional per-stock CSV endpoints in both languages.
- S10 — 61b7201 — Configure the saham.risanb.com Worker custom domain.
- S11 — 09ce590 — Suppress conflicting EPS and cross-currency valuation ratios.
- S12 — f834f1b — Retry interrupted price updates, preserve listing and dividend evidence, and verify CI.
- S13 — 5139fcf — Use current KSEI archives and document ownership coverage and source permissions.
- S14 — 3b64b16 — Backfill 2025 and 2026 disclosures for all 915 companies in IDX filing lists.

## Deviations

- Caller-directed AC8 follow-up added per-share CSV routes for dividends, splits, financials, shareholders, and investor types, plus old-code redirect ordering and CORS coverage.
- Caller-directed release preparation added the production Custom Domain declaration after Wrangler reported no deployed Worker and DNS returned NXDOMAIN. No deployment was run.
- The first Astro build attempt hit sandbox EROFS writing `.astro/content.d.ts`; the authorized worktree escalation rerun passed.
- The final Astro build used the current worktree. Uncommitted financial scraper/test and shareholder source-note edits were present; no source files were changed by the build.

## Known limitations

- AC14: the named major-holder file is unavailable on the permitted host. Named major-holder coverage remains unavailable; current source and ownership coverage is recorded in commit 5139fcf.

## Post-merge publication checks

- Verify the Cloudflare Workers Builds repository connection. The installed Wrangler CLI has no Workers Builds command, so this was not inspectable or configurable through that CLI.
- After the authorized deployment, verify Custom Domain DNS/TLS and live API/CORS responses at `saham.risanb.com`.
- Confirm a data commit triggers an automated Workers Build and site rebuild.
