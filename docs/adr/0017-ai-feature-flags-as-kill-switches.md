# 0017. Paid AI features keep their flags, as kill switches

- Status: Accepted
- Date: 2026-12-01
- Supersedes: [0013](0013-build-time-feature-flags.md), in part: "once the feature stays, remove the flag" no longer
  applies to a feature that calls a paid model (`CHAT_ENABLED`, and `JOB_MATCH_ENABLED` when job match ships)

## Context

ADR 0013 hides an unreleased feature with a build-time flag and removes the flag once the feature stays. The flag only
decides what the page shows: `/api/chat` kept answering with the flag off. Before launch that did not matter, since
Production holds no reason to call the route. After launch, the chat calls a paid model on every question, so the
owner wants one switch that takes the whole feature off in production if something goes wrong: a model that starts
answering badly, a cost spike, an abuse pattern the rate limits do not stop.

Turning the flag off would have hidden the button, but anyone could still `POST /api/chat` and spend.

## Decision

- A feature that calls a paid model keeps its flag after launch, as its kill switch, one flag per feature, so one can
  be turned off without the other: `CHAT_ENABLED` for the chat now, `JOB_MATCH_ENABLED` for job match when it ships
  (its page `/job-match`, its entry points and `/api/job-match`).
- Every route of the feature checks its flag first: an API route answers `404` (`no-store`) before the rate limits
  and the model, a page calls `notFound()`. For the chat:
  `/api/chat` checks it first thing in `POST`: off, it answers `404`, the same as a route that does not exist. The comparison is written inline in `route.ts`, as in the
  layout (ADR 0013), and the value is inlined at build, so the page and the route always agree within a deployment.
- Turning a feature off: set its flag to anything but `true` for Production (or delete it) and redeploy. The runbook
  has the steps and the check.
- The rest of ADR 0013 stands: build-time flags, inline comparisons, the bundle check with the flag off. A feature
  that spends nothing is still un-flagged once it stays.

## Alternatives considered

- **A runtime switch (Vercel Edge Config):** off in seconds, without a redeploy. The page is prerendered, so the
  panel would have to be loaded at request time, and every request would read the switch: a new service and a slower
  page for a rare event. A redeploy takes a couple of minutes.
- **Keep the flag page-only:** revoking the Anthropic key in the Console also stops the spending, at once. It is kept
  as the emergency brake, but it leaves a visible button that only answers "unavailable", and the key has to be
  replaced afterwards.
- **Remove the flag as ADR 0013 planned:** then stopping the chat means a code change and a pull request.

## Consequences

- (+) One variable takes a feature off the page and its routes off the internet, with no code change; the chat and
  job match can be stopped independently.
- (+) The route cannot be reached in a deployment that hides the panel, before or after launch.
- (−) Off takes a redeploy (minutes), not seconds; the Anthropic key's revocation stays the instant brake.
- (−) Each flag is permanent code: a comparison where the feature is imported, one in each route, its declarations
  in `next.config.ts`, `turbo.json`, CI and `.env.example`.
