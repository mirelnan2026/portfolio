# 0019. Application patterns for the AI features

- Status: Accepted
- Date: 2026-12-06
- Extends: [0002](0002-layered-architecture.md)

## Context

The chat is live, and job match is being built. Both call a paid model from a route, turn its answer into a checked
result, and show it in a panel that waits for a request. The chat grew its shape step by step: its handler already
stops at the first failed step, but its tool loop takes the Anthropic client directly (its tests build fake API
messages), and its panel keeps four separate pieces of state, so combinations that mean nothing (a question waiting
while an error is shown) cannot be ruled out by the types. Job match is the moment to choose one shape for both, so
a reader of one feature can read the other, and a test of one looks like a test of the other.

## Decision

Every feature that calls a model follows three patterns.

1. **The model behind a port.** The feature's logic depends on a small interface of its own, in the feature's
   terms, never on the Anthropic client: job match's `JobMatchModel` (`extract`, `match`), the chat's `ChatModel`
   (one request of the tool loop: text, tool calls, or a named failure). One adapter builds the request from the
   shared settings and reads the response (job match's `extractRequest` and `readExtract`); the route passes it in,
   tests pass a fake that returns results, not API messages. The evaluations use the same request builders and
   readers, so they still measure what production sends.
2. **The handler is a pipeline of results.** Each step returns `{ ok: true, value }` or `{ ok: false, failure }`;
   the first failure leaves with its name, which is what the counters record (`failed:<reason>`) and what the visitor
   never reads. No step throws for an expected outcome, and none repairs a failed one.
3. **A panel that waits for a request is driven by a reducer.** Its state is one discriminated union (for job match:
   idle, editing, analysing, result, error) changed only by named actions in a pure, tested reducer, so impossible
   combinations cannot be written; what the page shows (a button's reason, a message) is a pure function of the
   state.

**Order.** Job match is built with the three from the start. The chat then moves in two pull requests, each changing
one thing and no behaviour: its model behind a port (a test checks that the request sent to the API is identical, so
no paid evaluation is needed), then its panel on a reducer (the existing end-to-end and accessibility tests unchanged
and passing, plus reducer tests, and a pass on a preview). The chat's handler already has the second pattern.

## Alternatives considered

- **Keep the client injected directly, as the chat does now.** It works, but each test has to build API messages,
  and the feature's logic knows the API's shapes (stop reasons, content blocks) instead of its own outcomes.
- **Exceptions for failures.** Shorter at the call site, but an expected outcome (a cut-off answer, a refusal, text
  that is not a job description) would look like a crash, and nothing would make a caller handle each one.
- **`useState` per field in the panels.** Fine for one or two values; the chat's panel shows how four drift apart.
- **A state machine library** (XState) for the panels: more than two panels need, and another dependency to keep.
- **A circuit breaker** around the model: timeouts, the rate limits, the SDK's own retries and the workspace's spend
  limit already bound a provider outage at this traffic.
- **A shared stats module and an event bus** for the counters: decided when job match's counters exist next to the
  chat's, not before; `recordTurn` is already an injected callback.

## Consequences

- \+ One shape for both features: the same tests (a fake port), the same failure names in the counters, the same
  panel logic.
- \+ The model's API shapes stay in one adapter per feature; a change of API version or model touches that file.
- \+ Panel states and button reasons are unit tests, not only end-to-end ones.
- − Two refactors of a live feature, each a pull request with its own checks; until they land, the chat and job
  match differ.
- − One more interface per feature, and an adapter whose only job is translation.
