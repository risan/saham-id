# Launch check across all children

Status: ready
Type: chore
Route: quick-change — a verification pass with README fixes, no new behavior
Next: build
Scout: /home/risan/projects/code/stocks/.works/idx-stocks/scout-reksadana-id.md

## Request
The parent's acceptance criteria, checked on the combined result (`/home/risan/projects/code/stocks/.works/idx-stocks/brief.md`).

## Goal
The live site and dataset meet every parent criterion together, and the README describes all of it.

## Target
- `/home/risan/projects/code/stocks` on `main` after rows #1–#6 of `/home/risan/projects/code/stocks/.works/idx-stocks/roadmap.md`.

## Acceptance criteria
- AC1 — `npm test` and `npm run build` pass on `main`, and the build output is within Cloudflare's limits.
- AC2 — `https://saham.risanb.com/api/stocks/BBCA.json` holds prices from 2004, adjusted prices, dividends and splits,
  financial results, and shareholders, and the BBCA page in both languages shows each of them.
- AC3 — The compare page plots BBCA against IHSG.
- AC4 — The README lists every data folder with its source and update schedule, the full API, and the disclaimer.
- AC5 — Three days in a row of scheduled runs committed data or ended green on a holiday.
