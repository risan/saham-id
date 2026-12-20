# IDX stocks — check

Status: fixed
Diff: main...6f8440bc3784d925decebbb0774b65f811ff8c14
Contract: brief.md 908b1aaffd6ee92e11f21a6ec014eecf409a4295
Suite: `npm test` → ℹ tests 108; ℹ pass 108; ℹ fail 0
Run: local HTTP `GET /api/stocks/BBCA.json` against final dist → 200, BBCA, 5,555 history rows, 7 financial reports; temporary server shut down. Worker CSV smoke against built assets → prices/financials/shareholders/investor-types 200 with CORS *, unknown price CSV 404 with CORS *.
Verify: 3 rounds, same-family (Codex), fresh SOL high reviewers; final round rerun once for exact answer-format compliance — "Verdict: delivers the plan as-is"

SOL recommends MERGE subject to green PR checks. No code findings remain. Next skill: `ship-pr` (not run here).

The aggregate initial-release brief was the sole contract; no separate implementation plan exists. Verified HEAD is on feat/first-build in /home/risan/projects/code/stocks-build. Only work-folder changes remained after the accepted fixes were committed by the caller. Review covered complete source files, failure preservation/recovery, manual rename semantics, price adjustments and ratios, static API/CORS, workflows, downloads, deployment configuration, and regression strength. No production changes, push, or deployment were performed.

Production build on the final head: `npm run build` → 1,992 pages; `dist/ has 3068 files (limit 19000).`; `dist/_redirects has 0 redirects (limit 2000).`; no file exceeds the configured 24 MiB guard. All 108 tests passed after the final code correction, with two test workers. Caller browser QA was clean in both languages, including API documentation and all 11 ZIP downloads.

## Fixed
- 92c6497 — Major AC5/AC14: KSEI months are marked complete only after every company file succeeds; interrupted imports retry idempotently. Regression interrupts storage after BBCA, retries normally, verifies the missing company recovers, then verifies completed archives are skipped.
- 5fd122a — Major AC7: the supported manual current_code registry now combines historical prices, corporate actions, financials, holders and investor types into the canonical stock. Alias records are removed from the explorer; chained redirects resolve to the canonical code; alias cycles fail. Integration coverage exercises OLD→MIDDLE→NEW continuity, current price precedence, and page/JSON/CSV redirects. README documents the manual registry operation.
- 6f8440b — Minor AC7/AC11, found in re-verification: current-code dividends win equal-source conflicts while IDX keeps priority over Yahoo. Regression asserts both the corrected dividend and its adjusted-price effect.

## Open
- External coverage, accepted release limitation — AC14 named major holders remain incomplete: the official PDF is unavailable on the permitted host (HTTP 503). Existing files contain public-float/profile rows and KSEI aggregate investor types; README and site disclose that limitation. No protection bypass was attempted. This is a partial external deliverable, not an unresolved code defect.
- External source content — financial filing lists cover 915/915 companies; 65 source rows have no figures. Missing provider figures are not fabricated and do not block the code merge.
- PR/launch checks — run the authorized GitHub runner connectivity check and green CI on the PR; configure the home fallback if runners are refused. Verify the DATA_FETCH_ENABLED setting for authorized daily runs.
- PR/launch checks — confirm the Cloudflare Workers Builds repository connection, deployment and saham.risanb.com DNS/TLS, live API/CORS, and that a data commit triggers a rebuild. AC18 live delivery remains pending these authorized release steps.

Gate prompts and full answers: /tmp/stocks-check.SULEgh/r1.*, r2.*, r3.*, r3-retry.*. The first r3 answer was semantically clean but rejected by the strict zero-findings verdict parser; its permitted fresh same-round retry passed with zero findings. No extra code-review scope was introduced in that retry.
