# Launch fixes — build

Status: complete
Contract: brief.md
Branch: feat/launch-fixes in /home/risan/projects/code/stocks/.claude/worktrees/launch-fixes — base main @ fd73f1171cf40fb400f43f9a6330e4e7156ac5b3
Builder: Codex
Tests: `PATH="$HOME/.nvm/versions/node/v26.15.1/bin:$PATH" npm test` → `ℹ tests 186`, `ℹ pass 186`, `ℹ fail 0`; `npm run cf:package` → passed (3,068 files); `npm run cf:dry-run` → passed

## Steps
- S1 — bafd55b — Added GET, HEAD, and OPTIONS handling with CORS coverage for JSON and CSV routes; focused Worker tests passed, 72.
- S2 — 327d2d5 — Added issuer ownership disclosure support and shareholder source labels; focused holder and messages tests passed, 12.
- S3 — a7e0434 — Restored supported financial values from versioned filings and left unsupported values blank; focused financial tests passed, 16; 6,077 complete core rows, 196 revenue blanks, and one EPS blank.
- S4 — 4e594e2 — Added prebuilt local and Workers Builds deployment paths with target checks; package and dry-run checks passed.

## Deviations
- `npm audit` remains at four moderate `css-what` advisories through `svgo` → `css-select`. `npm audit fix --ignore-scripts` found no compatible fix; `--force` proposes downgrading Astro to 5.15.9, so no breaking dependency change was applied.
- Changes are already present in the shared branch commit; this report remains uncommitted.
- AC6 remains a separate post-merge operator verification step; no production deployment or live verification was performed during this build.
- Next: `check`.
