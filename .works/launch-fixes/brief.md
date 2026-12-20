# Launch fixes: data, CORS, and Cloudflare delivery

Status: ready
Type: chore
Route: quick-change — close identified data and release gaps in the existing app
Next: build

## Request
Finish the outstanding launch fixes while preserving published prices, API shapes, and honest source coverage.

## Scope
- Financial and shareholder data, their record/page presentation, JSON and CSV routes.
- Repeatable local prebuilt deployment and automated Cloudflare Workers Builds configuration.

## Requirements
- R1 — Financial figures: restore a missing figure only from a reliable, permitted official attachment available to this work. Preserve its period, currency, publish date, and source link. Never infer a value or repair a unit by guessing. If no permitted attachment is available, leave the field empty and record the gap.
- R2 — Named holders: include names, share counts, percentages, dates, and sources only when an official permitted disclosure supplies them. Label aggregate public-float and KSEI investor-type rows as aggregates. Show a clear per-share gap when named-holder coverage is unavailable; do not infer identities from aggregates.
- R3 — CORS: every JSON API and CSV endpoint supports `GET`, `HEAD`, and `OPTIONS`. All responses, including errors, allow `Access-Control-Allow-Origin: *`; preflight declares the supported methods and headers; `HEAD` returns no body.
- R4 — Local deploy: provide a repeatable sequence of `cf` commands for building and deploying the prebuilt `dist/` to the expected `saham-id` Worker. The local command explicitly selects the `risan` profile; its credential is never stored in the repository or tracked files. This path does not invoke Wrangler.
- R5 — Workers Builds: Cloudflare-managed Workers Builds automatically builds and deploys `main` with the account context and managed build token supplied by the Cloudflare dashboard connection. No credential value or local profile contents enter tracked files or repository CI settings. A worker, account, branch, or environment mismatch fails before deployment.

## Acceptance criteria
- [ ] AC1 [R1] — Every restored financial field matches an available permitted attachment, including its period and currency. Fields without such evidence remain empty and are listed as gaps.
- [ ] AC2 [R2] — Every named-holder row matches its dated official source. Records distinguish named holders from public-float and KSEI aggregates; shares with no verified named disclosure state that gap.
- [ ] AC3 [R3] — Automated route tests cover `GET`, `HEAD`, and `OPTIONS` for each JSON API and CSV route, including error responses. They verify CORS headers and an empty `HEAD` body.
- [ ] AC4 [R4] — The documented sequence `npm run cf:package && npm run cf:dry-run && npm run cf:deploy:local` builds once, checks the output, then deploys that same artifact through `cf` with the local `risan` profile. It refuses a target other than `saham-id` on `saham.risanb.com`. It contains no Wrangler invocation or credentials.
- [ ] AC5 [R5] — The Workers Builds configuration targets `main` and `saham-id`, uses the Cloudflare-managed build token, and fails closed on an intentionally mismatched target. Tracked-file and repository-CI checks find no secret values or profile contents. Local commands explicitly name the risan profile.

## Post-merge verification — separate operator step
- [ ] AC6 — After merge, verify the Cloudflare build and deployed Worker identity, `saham.risanb.com` DNS/TLS, live API and CSV CORS for all three methods, and a subsequent data-only commit triggering a fresh build. Record evidence separately; local or pre-merge tests do not count as live verification.

## Must not change
- Existing IDX price values, API/CSV field names, or source provenance.
- Missing values without reliable permitted evidence.
- Never copy local Cloudflare credentials or profile contents to repository files. The profile name alone is required for local deployment.

## Out of scope
- Deploying to production during this build.
- Accessing blocked or unapproved source hosts or bypassing provider controls.

## Changes after build
- Local deployment intentionally uses the build → dry-run → deploy sequence to deploy the inspected artifact without rebuilding it. The required `risan` profile name is tracked; its credentials and profile contents remain local.
- The operator connects Workers Builds and its managed token through the Cloudflare dashboard. Both local and managed deployments validate the production domain's account ownership before deployment; token creation and AC6 live verification remain separate operator steps.
