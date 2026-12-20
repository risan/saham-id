# IDX stocks: open dataset, static API, and web explorer — roadmap

Status: ready

| # | Child | Route | After | Conflicts | Covers | Status |
|---|---|---|---|---|---|---|
| 1 | `work/price-dataset/` — repo scaffold, IDX master list and daily prices, daily job, code registry | bounded-change | — | — | AC1, AC2, AC3, AC4, AC5, AC6, AC7, AC16, AC17 | planned |
| 2 | `work/history-and-corporate-actions/` — Yahoo history before IDX, dividends and splits, adjusted prices | bounded-change | 1: data layout and registry; 3: stock page and per-share API | 4, 5, 6: stock page, per-share API, daily workflow, README | AC3, AC11 | planned |
| 3 | `work/site-and-api/` — static API, explorer, stock pages, API docs, downloads, deploy at saham.risanb.com | bounded-change | 1: data layout and registry | — | AC7, AC8, AC9, AC10, AC15, AC17, AC18 | planned |
| 4 | `work/index-levels-and-compare/` — IHSG, LQ45, IDX30 levels and the compare page | bounded-change | 1: data layout; 3: site and API | 2, 5, 6: daily workflow, README, message files | AC1, AC9, AC13 | planned |
| 5 | `work/financial-reports/` — quarterly and annual results and key ratios | bounded-change | 1: master list; 3: stock page and per-share API | 2, 4, 6: stock page, per-share API, daily workflow, README | AC1, AC12 | planned |
| 6 | `work/shareholders/` — major holders and ownership by investor type | bounded-change | 1: master list; 3: stock page and per-share API | 2, 4, 5: stock page, per-share API, daily workflow, README | AC1, AC14 | planned |
| 7 | `work/launch-check/` — every parent criterion checked on the combined live site | quick-change | 1–6: all children merged | — | AC1, AC2, AC3, AC8, AC9, AC11, AC12, AC13, AC14, AC15, AC16, AC17, AC18 | planned |

## Integration
- The data layout, CSV headers, and code registry from #1, read by #2–#6 — owner: final row #7 — check:
  `npm test && npm run build` on `main`, then the BBCA scenario in `work/launch-check/brief.md` AC2.
- The per-share API record and stock page from #3, extended by #2, #4, #5, #6 — owner: final row #7 — check:
  `https://saham.risanb.com/api/stocks/BBCA.json` and the BBCA page in both languages show every section.

## Changes
- 2026-12-20: first cut. #2, #4, #5, #6 can each follow #3 in any order, but not at the same time, because
  they edit the same stock page, per-share API, daily workflow, and README.
