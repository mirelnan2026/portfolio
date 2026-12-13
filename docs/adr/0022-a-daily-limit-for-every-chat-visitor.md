# 0022. A daily limit for every chat visitor together

- Status: Accepted
- Date: 2026-12-13
- Supersedes: [0011](0011-no-in-app-spending-caps.md)

## Context

[ADR 0011](0011-no-in-app-spending-caps.md) kept the chat's limits per visitor (5 questions a minute, 30 a day per IP)
and left the total to the Anthropic Console: the production workspace's monthly limit. It rejected a daily request
cap for every visitor together, since one heavy visitor would stop the chat for everyone, and named its own weak
point: a spread-out abuse from many IP addresses can use up the month's budget.

Two things changed. Job match launched with its own limit for every visitor together
([ADR 0018](0018-job-match-as-a-two-step-chain.md)), so the mechanism exists and is tested. And the chat and job match
spend from the same production workspace: an abuse of the chat that reaches the monthly limit takes job match offline
too, for the rest of the month, right when a public post brings the most visitors. One heavy visitor is already
stopped by the per-IP limits; what is left is many addresses, which only a shared count can bound.

## Decision

- **The chat gets a daily limit for every visitor together**, `chat-global`, as job match has: a sliding window of
  24 hours counted per environment (a preview never uses production's), checked after the visitor's own limits, so a
  blocked burst uses neither the visitor's allowance nor everyone's. A 429 reads "The chat has reached its limit for
  today. Try again tomorrow." and is counted as `limited:global`.
- **The number lives only in the environment**, `CHAT_GLOBAL_DAILY_LIMIT` (digits only, from 1, the same rule as
  job match's), read on the first request. Missing or invalid, the chat is closed: a generic `503` before any limit,
  reported to Sentry once per instance.
- **Kept from 0011:** no money counted in the application; the Console's monthly limit stays the final bound; amounts
  and limits stay out of the repository.

## Alternatives considered

- **Keep 0011 as it was.** A spread-out abuse would stop both AI features until the next month, and the counters would
  show it only after the money was spent.
- **A workspace and key per feature.** An abuse of the chat would no longer stop job match, but the chat itself would
  still be offline for the month. It needs no code and can be added later; a daily bound is still needed for the chat.
- **A same-origin check on the chat** (job match has it). It stops only naive scripts: a script sets any `Origin`.
  It comes with the chat's planned refactor of its route guards.
- **A daily cap in money.** The cost of every question is already counted (`costMicroUsd`), but a money cap needs a
  read before every question and a second budget to keep in step with the Console; a request count bounds the same
  thing within the measured cost per question.

## Consequences

- (+) The most a day of abuse can spend is bounded, and the month's budget outlasts an attack of a few days, so job
  match keeps working.
- (+) One mechanism for both AI features: the same policy, the same environment rule, the same counter field.
- (−) During an abuse, real visitors find the chat busy until the window frees up; the rest of the site and job match
  keep working.
- (−) The number has to be chosen and revisited: too low, a good day of real traffic closes the chat; the
  `limited:global` counter says when.
- (−) One more variable to set on Vercel; without it the chat is closed, by design.
