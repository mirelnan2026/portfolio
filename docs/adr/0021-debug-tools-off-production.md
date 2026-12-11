# 0021. Debug tools, built everywhere but production

- Status: Accepted
- Date: 2026-12-11
- Extends: [0013](0013-build-time-feature-flags.md)

## Context

Job match is improved from real results: the owner runs a description on a preview and pastes what the page shows
into a review session, where each requirement, its evidence and its match are judged. Copying it by hand loses most of
it: the summary and the table come as loose lines, without the evidence ids, the importance each row started at, the
points, or which build produced them, and a long table takes several copies.

Such a tool must never reach production. It would put a button meant for the owner in front of every visitor, and its
code would ship in the bundle for nothing.

## Decision

**A debug tool is built into every build except production's.** `next.config.ts` inlines two values from
`debugToolsEnv(process.env)` (`lib/deployment.ts`, tested): `DEBUG_TOOLS`, `"true"` unless `VERCEL_ENV` is exactly
`production`, and `DEBUG_BUILD`, the deployment that built the page (`preview@1a2b3c4`, or `local`). Both are empty on
production. A debug component is rendered behind `process.env.DEBUG_TOOLS === "true" ? … : null`, written inline in
the module that imports it, as the feature flags are (ADR 0013), so the production build drops its code.

The first tool is job match's **Copy debug data** (`features/job-match/components/debug-copy.tsx`), under a result in
a dashed box labelled "Debug · not on production": it copies the result as the page holds it to the clipboard, as
JSON (`debugDataOf` in `features/job-match/debug-data.ts`, pure and tested): the description it answered, every row
with its evidence (ids included), its starting and current importance and its points, what is left for the interview,
the coverage and its band, the summary, the build and the time. Only what the page already holds: the route and its
stream do not change, and nothing is sent anywhere.

## Alternatives considered

- **A flag of its own (`JOB_MATCH_DEBUG_ENABLED`), set on Preview and locally.** Explicit, like the other flags, but
  one more variable in five places, and one that could be set on Production by mistake. Derived from Vercel's own
  variable, there is nothing to set.
- **Server data too** (the raw extract and match answers, timings, tokens, sent on the stream off production).
  Useful to see what the model wrote before the checks, but it changes the stream's contract and the route, a larger
  change with its own security review. Left for when the page's data is not enough.
- **A hidden query parameter or keyboard shortcut on production.** Rejected: anything on production is reachable by
  a visitor, and the code would ship.

## Consequences

- \+ A result goes from the preview to a review in one click, whole, with the ids and the build that made it.
- \+ Production carries none of it: a build with `VERCEL_ENV=production` has no "Copy debug data" in `.next/static`
  or `.next/server` (checked 2026-12-11).
- \+ Local and CI builds have it, so the e2e tests and axe cover it.
- − Like `isProductionDeployment`, it trusts `VERCEL_ENV` at build: a build made for a preview is a preview build.
- − `VERCEL_GIT_COMMIT_SHA` is now a build input (`turbo.json`), so Turborepo's cache is per commit on Vercel.
- − A copied result from a real job description holds that description: it is for review only, never an evaluation
  case (those stay synthetic, ADR 0018).
