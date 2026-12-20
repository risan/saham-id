# Launch fixes — check

Status: fixed
Diff: main...54226f36d0bceb4f04122c709245a3eb85e03a63
Contract: brief.md e2e463f9440200bde79d6305ce58a5eb31883e9d
Suite: `npm test` → ℹ tests 198; ℹ pass 198; ℹ fail 0. `npm run cf:package` → Prepared Cloudflare Build Output v1: 3068 assets.
Run: local HTTP Worker against built dist assets → GET/HEAD/OPTIONS JSON and CSV successes and 404 errors returned CORS *, with empty HEAD bodies. Browser verification of BBCA/AADI/EDGE in both locales passed at 390 px, with no page or console errors; screenshots `/tmp/stocks-launch-fixes-qa-final/`.
Verify: 2 rounds, same-family (Codex), fresh SOL high — "Verdict: delivers the plan as-is"
Merge: approved for merge on the checked head. Dashboard connection and AC6 remain separate operator steps.

## Fixed
- 544e6f0 — Restored six exact CSV response assertions covering field names, values, content type, comma escaping, and quote escaping.
- b84e1a0 — Required explicit presentation currency before importing financial figures. Missing or invalid currency leaves figures empty, records a warning, and preserves prior verified records. Added missing/invalid metadata and non-IDR instance coverage.
- Evidence only — Independently confirmed TLKM Q1 EPS Rp43.90 in the downloaded official Telkom statement, PDF pages 5 and 77; `.works/launch-fixes/finance-other.md` records the direct evidence. CSV value remains unchanged.
- 882f8ef — Added the named-holder disclosure gap for KSEI-only shares and wrapped long profile links. Final browser checks confirmed EDGE's gap and AADI's mobile fit.
- 54226f3 — Required managed token/account context and validated the active production zone owner before CI deployment. Stub tests prove account mismatches stop before deployment and the accepted path uses no local profile. Shared zone parsing preserves the local profile path; README documents account configuration and Zone Read permission.

## Assessment
- AC1–AC5 deliver the pre-merge contract. Restored financial and named-holder values retain documented official evidence, unsupported figures remain gaps, and public-float/KSEI aggregates remain distinguished from named disclosures.
- JSON/CSV route tests cover GET, HEAD, OPTIONS, errors, and old-code redirects. IDX prices and API/CSV field names are preserved.
- The accepted deployment/profile clarifications are documented under the brief's Changes after build. No unresolved gate findings or undocumented product additions remain.
- Review prompts and answers: `/tmp/launch-check-review.PsMfGM/r1.prompt`, `r1.answer.md`, `r2.prompt`, `r2.answer.md`.

## Operator follow-up
- Connect Workers Builds to main and saham-id through the dashboard with the managed token, Zone Read permission, and the owning CLOUDFLARE_ACCOUNT_ID. No credentials were created or stored by this check.
- AC6 remains unverified until after merge: verify build/deployed Worker identity, production DNS/TLS, live JSON/CSV CORS for all three methods, and a fresh build triggered by a data-only commit. Local checks do not count as live evidence.
- The build report records four existing moderate css-what advisories with no compatible nonbreaking fix; this check did not widen dependency scope.
- Next skill: ship-pr.
