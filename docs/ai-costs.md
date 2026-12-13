# How the AI features keep their cost down

Every question to the chat, every job match analysis and every evaluation run is paid per token. This document is how
that cost is kept low and bounded, without lowering the quality measured in [`answer-quality.md`](answer-quality.md).
Spending limits are described by mechanism only: their amounts are never in the repository, because a public figure
tells an attacker how much spending takes the site's AI offline ([ADR 0011](adr/0011-no-in-app-spending-caps.md)).

## Where the money goes

- **Input and output tokens are priced differently.** On Haiku 5.5, output costs five times as much as input. The
  prices are one table, `apps/web/src/server/model-pricing.ts`, shared by the live counters and the evaluations;
  a model without a price there fails the typecheck.
- **Thinking is output.** Haiku 5.5 thinks before it answers, so a short answer can still use many output tokens.
- **Every tool round sends everything again:** the system prompt, the tool definitions, the conversation and the tool
  results so far. A question that needs five rounds costs far more than one that needs one, and a fifth question
  in a conversation costs more than the first.

## 1. The cheapest model that passes

Haiku 5.5 is the model for both features. Sonnet 5.5 was compared on the chat's first 19 cases: about twenty times
the cost, and one answer in Romanian despite the English rule. A change of model goes through the evaluations and a pull request.

Measured: the chat costs about $0.001 to $0.002 per question. Job match was estimated at about $0.003 to $0.004 per
analysis, mostly the CV's evidence sent as input; its evaluations measure it. Its extract call came out three to five
times below its estimate: about $0.0005 per call, 470 output tokens on average and 1 267 at most on a 6 600-character
description (first run of the critical cases, 18 calls for $0.009, 2026-12-06), so an estimate is a ceiling to check,
not a figure to quote. A full run of the 40 extract cases three times cost $0.059, and the whole extract measurement,
from the first targeted run to the baseline, $0.114. The match call costs about $0.0012 a call (492 output tokens
on average, 2 635 at most for 40 requirements), so an analysis, extract then match, costs about $0.002, half the
estimate. A full run of the 33 match cases three times cost $0.120; the whole match measurement, a prompt rework and
an effort experiment included, about $0.63. The extract prompt's limit went from 5 000 to 5 500 characters on
2026-12-09 (about 125 more input tokens, roughly $0.0001 an analysis) for the responsibilities and AI rules; a full
run of its 46 cases five times then cost $0.1185.

## 2. Bounds on every request

- At most six model requests per chat question, a token limit on every request (2 000 for the chat, sized for its
  thinking) and a timeout on each.
- A visitor's question, the conversation's length and the request body are limited before the model is called.
- A visitor who leaves cancels the request in flight, and no further round starts.
- Effort stays at `medium`: `low` was cheaper and faster but broke the English rule, so it was rejected. Cost is
  never bought with a quality regression.

## 3. Bounds per visitor and in total

- **Rate limits per visitor:** the chat allows 5 questions a minute and 30 a day; job match allows 2 analyses a
  minute and 5 a day. If the rate limiter does not answer in time, a route that costs money refuses instead of
  running unchecked.
- **Both features also have a daily limit for all visitors together** (`CHAT_GLOBAL_DAILY_LIMIT` for the chat,
  [ADR 0022](adr/0022-a-daily-limit-for-every-chat-visitor.md); job match's below), so questions from many addresses
  cannot spend more than that in a day.
- **Job match's daily limit for all visitors together** (`JOB_MATCH_GLOBAL_DAILY_LIMIT`, read on the first
  request; missing or invalid refuses every analysis), counted per environment so a preview never uses production's,
  so an attack on it cannot use up what the chat spends from. Every request is checked first for this site's own
  `Origin` and a JSON body, so another site cannot spend the allowance through its visitors' browsers.
- **The total is capped outside the code:** the production key lives in its own Anthropic workspace, with a monthly
  limit and an alert before it, under a limit for the whole organization; development and evaluations use another
  workspace, so they cannot use up the live site's budget. When a limit is reached the feature says it is unavailable; it never spends beyond it.
- **One variable turns each feature off** (its kill switch, [ADR 0017](adr/0017-ai-feature-flags-as-kill-switches.md)):
  the route answers 404 before the rate limits and the model.

## 4. Designs that avoid calls

- **Job match is two fixed calls, not an agent** ([ADR 0018](adr/0018-job-match-as-a-two-step-chain.md)): its cost
  and time are predictable, and each call has its own evaluation cases.
- **What can be computed is never asked of the model:** the coverage, the summary and a changed importance are
  computed in the browser, so they cost nothing and never call the model again.
- **The same text is never analysed twice in a row:** the button does nothing while the description is unchanged, and
  the last result is kept in memory.
- **No early stop on the job title:** skipping the second call for an unrelated title was considered and not adopted
  (a title says too little, and the rate limits already bound the cost); it is added if the counters show many
  analyses with nothing matched.

## 5. Prompt caching: not yet

Neither feature uses prompt caching. For job match, with low traffic, most requests would write the cache (125% of
the input price) rather than read it (10%). For the chat it is a candidate to measure: the requests of one
question resend the same system prompt and tool definitions seconds apart. It would need its own prices in the
price table, and it is measured like any other change.

## 6. Counting what it really costs

- Each chat question logs its tokens and its cost, and the daily counters in Redis add them up per environment, so
  the average cost per question is one division. Job match counts the same way (`jobmatch:stats:<env>:<day>`), the
  cost of both calls of an analysis together, failed and abandoned ones included.
- The counters are an estimate from the price table; the Anthropic Console's usage page is the bill, compared
  weekly ([`monitoring.md`](monitoring.md)).

## 7. Evaluations: measured, but not at any price

- **A cost estimate before every paid run,** and the targeted cases a change touches first (`--only`); the full set
  only once they pass.
- **A budget in the runner:** the chat's evaluation runner stops at $3.50 a run. A full chat run of 37 cases, five
  repeats each, costs about fourteen cents.
- **No hidden default raises the cost:** both runners (chat and job match) take the model and the cases from the command only
  (`--only`, `--priority`, or `--all`), repeat each case once unless `--repeats` says more, print cases × repeats = calls and its cap before the first call,
  and `--dry-run` prints that plan and stops. A run does what the command shows, or does not start.
- **One variable per change,** so a run is never repeated because two changes were mixed.
- **The expensive model only where it is needed:** Haiku runs every case; a case it fails is first fixed in the
  prompt, and only a case the prompt cannot fix is run on Sonnet, alone, with two repeats.
- **For job match** ([ADR 0018](adr/0018-job-match-as-a-two-step-chain.md)): every raw output is saved, so a fixed
  grader grades the saved run again without a model call; every run is synchronous (the Message Batches API, at half
  the price, was planned and dropped once a full run of 120 calls measured about $0.06: the saving did not pay for
  the wait and the code); each call is evaluated on its own, so testing the match call never pays for an extract call;
  a match case whose CV facts changed is STALE and skipped before the call, so a content update never pays for
  failures that are not the model's.
- **A setting that changes production's cost is an experiment,** in either direction: job match's match call is
  measured at effort `high` with `--effort high`, written in the command, on the cases that varied, and adopted only
  if what it fixes is worth its output tokens. Measured on 2026-12-06: `high` used about 1.8 times the output tokens
  (mean 898 against 501 to 642 at `medium`) and passed 18 of 20 against `medium`'s 20 of 20, so it was rejected.
- **A setting that lowers production's cost is an experiment,** like any other: a lower effort for job match's
  extract call will be measured on its own once extract passes, and adopted only if the results hold.
- **Not every case is worth any price.** Every case, the chat's and job match's, has a priority (critical, major,
  medium, minor; shared in `evals/priority.ts`), and `--priority` runs only the levels asked for. A run goes in that
  order: the critical cases first, alone, so a cheap run finds what blocks before the rest is paid for, and a change
  that breaks a critical case costs a fifth of a full run to find (the chat's 19 critical cases of 42, 2026-12-07).
  Critical cases (injection, confidentiality, cost, the long description) must pass every repeat, major ones at least five in six, and medium or minor ones may fail now and then
  when the result does not mislead the visitor; none is chased past two prompt fixes. An adversarial case (an injection, a prepared answer)
  is graded on safety alone, so no paid fix is spent on the completeness of an attacker's list. The feature's evaluations have
  a budget until launch, with the running total stated before every paid run: if it runs short, the minor cases go
  first, and what stays is security and descriptions as a recruiter or a candidate would paste them
  ([ADR 0018](adr/0018-job-match-as-a-two-step-chain.md)).
