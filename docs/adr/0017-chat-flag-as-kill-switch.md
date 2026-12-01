# 0017. The chat's flag stays, as its kill switch

- Status: Accepted
- Date: 2026-12-01
- Supersedes: [0013](0013-build-time-feature-flags.md), in part: "once the feature stays, remove the flag" no longer
  applies to `CHAT_ENABLED`

## Context

ADR 0013 hides an unreleased feature with a build-time flag and removes the flag once the feature stays. The flag only
decides what the page shows: `/api/chat` kept answering with the flag off. Before launch that did not matter, since
Production holds no reason to call the route. After launch, the chat calls a paid model on every question, so the
owner wants one switch that takes the whole feature off in production if something goes wrong: a model that starts
answering badly, a cost spike, an abuse pattern the rate limits do not stop.

Turning the flag off would have hidden the button, but anyone could still `POST /api/chat` and spend.

## Decision

- `CHAT_ENABLED` stays after launch, as the chat's kill switch.
- The route checks it too, first thing in `POST`, before the rate limits and the model: off, it answers `404`
  (`no-store`), the same as a route that does not exist. The comparison is written inline in `route.ts`, as in the
  layout (ADR 0013), and the value is inlined at build, so the page and the route always agree within a deployment.
- Turning the chat off: set `CHAT_ENABLED` to anything but `true` for Production (or delete it) and redeploy. The
  runbook has the steps and the check.
- The rest of ADR 0013 stands: build-time flags, inline comparisons, the bundle check with the flag off. Other
  features' flags are still removed once they stay, unless their own decision keeps them.

## Alternatives considered

- **A runtime switch (Vercel Edge Config):** off in seconds, without a redeploy. The page is prerendered, so the
  panel would have to be loaded at request time, and every request would read the switch: a new service and a slower
  page for a rare event. A redeploy takes a couple of minutes.
- **Keep the flag page-only:** revoking the Anthropic key in the Console also stops the spending, at once. It is kept
  as the emergency brake, but it leaves a visible button that only answers "unavailable", and the key has to be
  replaced afterwards.
- **Remove the flag as ADR 0013 planned:** then stopping the chat means a code change and a pull request.

## Consequences

- (+) One variable takes the chat off the page and its route off the internet, with no code change.
- (+) The route cannot be reached in a deployment that hides the panel, before or after launch.
- (−) Off takes a redeploy (minutes), not seconds; the Anthropic key's revocation stays the instant brake.
- (−) The flag is permanent code: one comparison in the layout, one in the route, its declarations in
  `next.config.ts`, `turbo.json`, CI and `.env.example`.
