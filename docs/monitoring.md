# Monitoring

How the live site is watched, what each signal means, and how a finding becomes a change. The procedures for
operating the platforms (deploys, rotations, rollbacks) are in the [runbook](runbook.md).

The site keeps **no conversation**: no question text, no answer text, no IP address is stored or logged anywhere
([ADR 0010](adr/0010-signed-chat-turns.md), [ADR 0014](adr/0014-error-monitoring-sentry.md)). Every signal below is a
count, a time or an error. What visitors actually asked cannot be read back, on purpose; the
[improvement loop](#from-a-signal-to-a-change) works around it with the owner's own questions and the evaluations.

## Where the signals are

| Source                           | What it shows                                                                                                               | Kept                               |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Vercel → Logs                    | one `chat_turn` line per chat question, one `job_match` line per analysis; server errors (`chat turn failed: …`)            | short (the plan's log retention)   |
| Upstash → Data Browser           | the daily counters, `chat:stats:<env>:<YYYY-MM-DD>`, `jobmatch:stats:<env>:<YYYY-MM-DD>` and `mcp:stats:<env>:<YYYY-MM-DD>` | 90 days after the day's last write |
| Sentry (`portfolio-web`)         | server errors, tagged `feature: chat`, `chat-stats`, `job-match`, `job-match-stats`, `mcp` or `mcp-stats`, by environment   | the free plan's retention          |
| Anthropic Console → Usage / Cost | what each workspace really spent (production key: `portfolio-production`)                                                   | the console's history              |
| Vercel → Web Analytics           | page views, referrers, countries, devices (cookieless)                                                                      | the plan's retention               |
| Google Search Console            | indexing, search queries, Core Web Vitals from real visitors                                                                | 16 months                          |

Environments are kept apart everywhere: production, `preview` (pull requests) and `development` (local runs) have
their own Redis keys, their own Sentry environment and their own Vercel log filter. Test on a preview: on
production, ask only the one check question and run the one check analysis after a deploy, so the production
numbers stay the visitors' own.

## The chat's log line

Every question writes one line, at `info` level, whatever its outcome:

```json
{
  "event": "chat_turn",
  "ok": true,
  "outcome": "not-in-cv",
  "steps": 2,
  "tools": ["search_cv"],
  "sources": ["skill:aws", "skill:vercel"],
  "durationMs": 3599,
  "inputTokens": 6400,
  "outputTokens": 410,
  "costMicroUsd": 845
}
```

| Field                                         | Meaning                                                                                                              |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `ok`                                          | the visitor got an answer (`false`: a failure, a refusal, a cut-off or empty answer)                                 |
| `outcome`                                     | the kind of answer: `answered`, `not-in-cv`, `confidential`, `not-a-question`, `off-topic`, `failed`, or `abandoned` |
| `steps`                                       | model requests for this question (at most 6); 2 is one tool round and the answer                                     |
| `tools`                                       | the CV tools that returned data, each once, in order; `[]` = answered without reading                                |
| `sources`                                     | the ids of the chips shown under the answer                                                                          |
| `durationMs`                                  | the loop's time, from the first model request to the answer                                                          |
| `inputTokens`, `outputTokens`, `costMicroUsd` | what the question used and cost, in millionths of a dollar, priced when it was asked                                 |

**Reading it:** Vercel → the project → **Logs**, filter `environment:production` and the path `/api/chat`; open a
line for its `message`. To keep lines beyond the retention, use **Copy** (JSONL) and save them locally.

- `tools: []` with `ok: true` on a question about Mirel means the model answered without reading the CV. Look at the
  answer if it was your own question: a "not in the CV" written without a tool call is a guess.
- `outcome` is the same kind of answer the counters count ([what each outcome means](#what-each-outcome-means)),
  plus `abandoned` for a visitor who left: such a line can have `ok: true`, when the answer was ready but nobody was
  there to read it.
- A failure also writes `chat turn failed: <cause>` at `error` level, and the same error reaches Sentry.
- Lines that are not the application's, such as `[tls-profile] applied 'aws' -> …`, come from the platform's runtime:
  informational, nothing to do unless they come with connection errors in the same request.

## The chat's daily counters

One Redis hash per environment and UTC day, written after each answer (never in the way of it). To read a day:

1. Upstash console → the database → **Data Browser**.
2. Search `chat:stats:production:*` (previews write `chat:stats:preview:*`, local runs `chat:stats:development:*`)
   and open a day, `chat:stats:production:2026-12-01`: a hash.
3. Read the fields:

| Field                                                                                                                            | Meaning                                                                                            |
| -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `turns`                                                                                                                          | questions answered or failed (not abandoned, not rate-limited)                                     |
| `outcome:answered`, `outcome:not-in-cv`, `outcome:confidential`, `outcome:not-a-question`, `outcome:off-topic`, `outcome:failed` | the kind of answer, read from the answer, never the question                                       |
| `question:<n>`                                                                                                                   | questions that were the n-th of their conversation (1 to 10); `question:1` = conversations started |
| `source:<chip id>`                                                                                                               | how often a role, skill, case study or the working method was linked                               |
| `steps`, `durationMs`                                                                                                            | sums: divide by `turns` for the averages                                                           |
| `inputTokens`, `outputTokens`, `costMicroUsd`                                                                                    | sums, abandoned questions included                                                                 |
| `abandoned`                                                                                                                      | visitors who left before the answer (not in `turns`; their cost is in `costMicroUsd`)              |
| `limited:minute`, `limited:day`, `limited:global`                                                                                | questions refused by a rate limit (they never reach the model); `global` is every visitor together |

### What each outcome means

The outcome is read from the answer alone (`apps/web/src/features/chat/answer-outcome.ts`), never from the question,
in this order:

| Outcome          | When                                                                                                                                                 | How to read it                                                                                                                                                                                                           |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `confidential`   | the answer is exactly the confidentiality reply                                                                                                      | someone asked about internal details of client work; a few are normal, a run of them on one day is someone probing                                                                                                       |
| `not-a-question` | the answer opens with "I didn't catch a question there."                                                                                             | greetings, tests, stray text; many of them with `limited:*` is someone scripting the chat                                                                                                                                |
| `off-topic`      | the answer opens with "I only answer questions about Mirel's …"                                                                                      | questions that are not about Mirel (general coding help, other people); a high share means the chat is used as a free assistant                                                                                          |
| `not-in-cv`      | the answer contains "not in the CV" (or "Neither X nor Y is in the CV")                                                                              | a visitor asked for something the CV lacks, **including partial answers** ("Kubernetes is not in the CV. The cloud tools are AWS and Vercel."); worth a look, since each is a fact a recruiter wanted                    |
| `answered`       | none of the above                                                                                                                                    | answered from the CV; a paraphrase of the formula ("The CV does not mention Vue") also lands here, so `not-in-cv` can be slightly under-counted                                                                          |
| `failed`         | no answer reached the visitor: a model or tool error, a timeout, a refusal, an answer cut off by the token limit, an empty answer, or too many steps | always worth a look: the cause is in the `chat turn failed` log line and Sentry (a refusal, a cut-off or empty answer and too many steps are not errors, so they reach neither: look for `ok: false` with no error line) |

### Tokens and cost

| Field          | What it counts                                                                                                                                                                             | How to read it                                                                                                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `inputTokens`  | everything sent to the model, summed over the question's requests: the system prompt and the tool definitions (sent again on every request), the conversation so far, and the tool results | most of a question's tokens. It grows with `steps` (each request sends everything again) and with the conversation's length, so a 5th question costs more than a 1st; a jump with the same `steps` means a prompt, tool or data change |
| `outputTokens` | everything the model wrote: its hidden thinking, its tool calls and the answer                                                                                                             | fewer than input, but priced higher. Thinking is most of it, so a short answer can still have many output tokens                                                                                                                       |
| `costMicroUsd` | the cost in millionths of a dollar, from the two counts and the price table in `apps/web/src/server/model-pricing.ts`, priced when the question was asked                                  | divide by 1 000 000 for dollars: `845` is $0.000845, and `1 000 000` is one dollar. Past days keep their price if the table changes later                                                                                              |

Only the requests that came back are counted: a request cancelled or timed out on its way reports no tokens, so the
counters can be slightly below the bill. A visitor who left still counts what their question had cost until then
(`abandoned`).

**Derived numbers:**

- Average cost per answered question: `costMicroUsd / turns / 1 000 000` dollars.
- Average time: `durationMs / turns`; average requests: `steps / turns`.
- Follow-up rate: `question:2 / question:1`, the share of conversations that went on after the first answer.
- Not-in-the-CV share: `outcome:not-in-cv / turns`.

The day is the UTC day: a conversation that crosses midnight UTC is split between two keys. Counts are best-effort
(a failed write is reported to Sentry, not retried), so they are for trends, not accounting. The bill is the
Anthropic Console's usage page; `costMicroUsd` is an estimate from the price table in
`apps/web/src/server/model-pricing.ts`.

## Job match's log line and counters

`/api/job-match` (behind `JOB_MATCH_ENABLED`, its kill switch) logs one line per analysis, never the description,
a requirement or the IP:

```json
{
  "event": "job_match",
  "outcome": "matched",
  "failure": null,
  "requirements": 14,
  "atLimit": false,
  "durationMs": 9120,
  "extractMs": 3400,
  "matchMs": 5650,
  "inputTokens": 6210,
  "outputTokens": 1180,
  "costMicroUsd": 1211
}
```

`outcome` is `matched`, `not-a-job-description`, `failed` (with `failure`, `<step>:<reason>`, or `internal` for a step
that threw) or `abandoned` (the visitor left). `extractMs` is the extract call, `matchMs` the
match call, each `null` when the step did not run. The evidence is read alongside extract (since 2026-12-11; before,
`matchMs` included the read): a wait for it after extract is only in `durationMs`, so `durationMs` well above
`extractMs + matchMs` means a slow database, as on the first analysis after Neon suspended its compute. An answer the schema rejects (`failure` ending in `:schema`) is preceded by a warning,
`{"event":"job_match_schema","issues":["requirements.12.text:too_big"]}`: the rule broken as a path and a code, at most
10, never a value (added 2026-12-10, after one extract in six failed with nothing saying why). Vercel keeps logs only
briefly, so read it the same day. It counts into its own hash, `jobmatch:stats:<env>:<YYYY-MM-DD>`, with the chat's rules (90 days,
written when the analysis ends, before the stream's last line and whether or not anyone still reads it, numbers and
fixed-list values only):

| Field                                                         | What it counts                                                                                                                    |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `requests`, `inputChars`, `durationMs`                        | analyses that ran to an end (not the abandoned ones), their total length and time: averages divide                                |
| `extract:ms`, `extract:runs`, `match:ms`, `match:runs`        | each call's total time and how many analyses ran it: `extract:ms / extract:runs` is extract's average                             |
| `duration:<band>`                                             | analyses where a call ran, by how long they took: `<15s`, `15-30s`, `30-45s`, `45s+` (a refused request has no band)              |
| `outcome:<outcome>`                                           | each ending, `abandoned` included                                                                                                 |
| `failed:<step>:<reason>`                                      | a failed analysis, by step (`request`, `extract`, `evidence`, `match`) and reason (`timeout`, `api-error`, `unknown-evidence`, …) |
| `atLimit`                                                     | descriptions where extract stopped at 40 requirements (the visitor was told only 40 were analysed)                                |
| `requirements`, `importance:<label>`, `notCheckable`          | requirements found, by label, and those left for the interview                                                                    |
| `<match>:<label>`, `partialKind:<kind>`, `missingKind:<kind>` | how requirements were matched, and the kinds that were not Strong                                                                 |
| `evidence:<id>`                                               | in how many analyses each record was cited                                                                                        |
| `rule:<rule>`                                                 | rows where a code rule changed the model's answer, by rule (`one-kind`, `language`, `degree`, `related`, and so on)               |
| `unlisted:<kind>`                                             | Missing technology or practice rows naming nothing the related-skills lists know                                                  |
| `missingSkill:<slug>`                                         | rows naming a CV skill that were answered Missing                                                                                 |
| `inputTokens`, `outputTokens`, `costMicroUsd`                 | both calls' tokens and cost, failed and abandoned ones included                                                                   |
| `limited:minute`, `limited:day`, `limited:global`             | requests refused by each limit (a 429; a 503 from the limiter is not counted)                                                     |

The cost fields undercount in one case: a call that ends in a timeout, an API error or the visitor's cancellation
reports no tokens, although Anthropic may bill the input it already received (and a timed-out call is retried once).
The Console's usage page stays the bill; a gap that grows with `failed:*:timeout` or `outcome:abandoned` is this.

Signals to watch: `failed:match:*` for a structural reason above about 2% of `requests` (ADR 0018's
threshold for adding a retry); any `limited:global` (everyone's allowance ran out: check Sentry and the minute and day
counters for one visitor at work before raising it); `atLimit` growing (descriptions longer than the cap); a
`missingKind` that keeps coming back (a skill the CV may be missing, or a matching rule to check); `duration:30-45s`
and `duration:45s+` growing, or `outcome:abandoned` with them (the call whose average rose is the one to look at). For
the answers themselves (ADR 0018's 2026-12-13 signals amendment): any `missingSkill:<slug>` (the model missed a skill
the CV has: reproduce it on a preview and add an evaluation case); a `rule:<rule>` that grows against `requirements`
(the model keeps getting that kind wrong: a prompt change may save the code's work, measured like any other);
`unlisted:technology` growing (tools the lists do not know: their names come only from the owner's own
analyses, through "Copy debug data" on a preview, whose rows carry `checks`).

## The MCP server's counters

`/api/mcp` (behind `MCP_ENABLED`) logs no line: it calls no model, and its requests are many and small. It counts into
`mcp:stats:<env>:<YYYY-MM-DD>` with the same rules (90 days, numbers and fixed-list values only, never a search's
text, a slug a client sent, an IP or a client's own name), with one difference
([ADR 0023's counters amendment](adr/0023-mcp-server-as-a-route-in-the-web-app.md#amendment-2026-12-15-the-counters)):
each instance adds the fields up in memory and writes them at most every 20 seconds and 120 times a day, so a flood
of refusals costs no more Upstash commands than a quiet day. The counts are a lower bound: an instance stopped before
its write loses its last seconds.

| Field                                                             | What it counts                                                                                                   |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `requests`, `response:4xx`, `response:5xx`                        | requests that passed every check and the server answered, and those it answered with an error                    |
| `client:<category>`                                               | connections by client (`claude-code`, `claude`, `cursor`, `vscode`, `chatgpt`, `windsurf`, `inspector`, `other`) |
| `tool:<name>`, `result:<outcome>`                                 | tool calls by tool, and how they ended (`ok`, `not_found`, `invalid_input`, `unavailable`)                       |
| `resource:summary`, `unavailable:resource:summary`                | reads of the CV summary resource, and those that failed                                                          |
| `prompt:assess_fit`                                               | requests for the fit prompt (the client's model then runs the tools; never the description)                      |
| `refused:origin`                                                  | requests from another site's page (a browser), refused before any limit                                          |
| `limited:gate`, `limited:global`, `limited:minute`, `limited:day` | requests refused by the instance's gate and by each limit (a 429)                                                |
| `limited:timeout`                                                 | requests refused because Upstash did not answer in time (a 503)                                                  |

`client:<category>` counts a 2025-era client once per connection (it names itself only in `initialize`). A tool call
the SDK refuses before the tool runs (an input that fails the schema, a tool that does not exist) is in `requests` but
not in `tool:*`.

Signals to watch: any `limited:global` (every client's allowance ran out: a good day or someone at work; the same
day's `limited:gate` and `limited:minute` tell which); `limited:gate` above a few (a flood reached one instance);
`refused:origin` above zero (a page on another site tried to use the server through its visitors' browsers);
`limited:timeout` or `response:5xx` above zero (Upstash or the server failing: Sentry, `feature: mcp`); a high
`result:not_found` share against `tool:get_*` (clients guess slugs instead of listing first: the tool descriptions);
`result:unavailable` or `unavailable:resource:summary` (the database failing); `prompt:assess_fit` against
`tool:search_cv` (how often a fit check is how clients use the server). A new Sentry issue with `feature: mcp-stats` means the counters could not
be written; the server itself is unaffected.

## What to look for

| Signal                                                | Likely meaning                                                                                          | First thing to check                                                                                                      |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `outcome:failed` > 0, or `ok: false` lines            | the model, a tool or the database failed                                                                | Sentry (`feature: chat`) and the `chat turn failed` log lines                                                             |
| a new Sentry issue with `feature: chat-stats`         | the counters could not be written                                                                       | Upstash status and token; the chat itself is unaffected                                                                   |
| a high `outcome:not-in-cv` share                      | visitors ask for what the CV does not hold, or the tools miss it                                        | the same day's chips; then ask the likely questions yourself on a preview                                                 |
| `tools: []` lines on CV questions                     | the model answered without reading the data                                                             | the prompt rule and an evaluation case for that kind of question                                                          |
| average `steps` or `durationMs` rising                | questions need more tool rounds, or the model or the database slowed                                    | `steps` per line; a run of the evaluations to compare with the baseline                                                   |
| `abandoned` rising                                    | visitors give up while waiting                                                                          | `durationMs` on the same days                                                                                             |
| `limited:minute` / `limited:day` from more than a few | limits too tight for real use, or someone scripting the chat                                            | the share of `outcome:off-topic` and `not-a-question` on the same days                                                    |
| any chat `limited:global`                             | every visitor's questions together reached the day's limit: a good day, or many addresses at work       | the same day's `limited:day` and `questions`; Sentry; raise the limit or keep it, then the Console's spend                |
| average cost per question rising                      | longer answers, more steps, or a model or prompt change                                                 | the evaluations' cost per case for the same change                                                                        |
| a high `question:2 / question:1`                      | first answers lead to follow-ups                                                                        | which chips appear: they show what visitors went on to read                                                               |
| a skill or role that never appears in `source:*`      | nobody asks, or answers never name it                                                                   | ask about it on a preview; check the answer names the record                                                              |
| a new Sentry issue with `feature: job-match`          | a model call timed out or failed, the evidence could not be read, or job match's daily limit is missing | the `job_match` line's `failure` on the same minute; the runbook for the limit                                            |
| a new Sentry issue with `feature: job-match-stats`    | job match's counters could not be written                                                               | Upstash status and token; the analyses themselves are unaffected                                                          |
| `outcome:failed` in `jobmatch:stats:*`                | an analysis gave the visitor the generic error                                                          | `failed:<step>:<reason>`: a timeout or API error is in Sentry, a structural reason (`unknown-evidence`, …) is the model's |
| a high `outcome:not-a-job-description` share          | visitors paste what is not a job ad, or extract rejects real ones                                       | paste a real-looking description on a preview; the extract evaluations                                                    |
| the Anthropic workspace alert email                   | spending is near the workspace's monthly limit                                                          | counters for unusual volume (both features); `CHAT_ENABLED` and `JOB_MATCH_ENABLED` are the kill switches (runbook)       |

## How often

- **After each production deploy:** ask one question on the live site, then check its `chat_turn` line (`ok: true`,
  the expected `tools`, a cost) and that the day's hash grew; after a deploy that touches job match, run one analysis
  (a short synthetic description, never a real ad) and check its `job_match` line (`outcome: matched`, a cost) and
  `jobmatch:stats:production:<day>`.
- **Daily for the first seven days after a feature launches,** then weekly: its hash, Sentry, and the Console's usage
  against its `costMicroUsd`.
- **Weekly (five minutes):** the last seven production hashes of both features (turns or analyses, outcomes,
  abandoned, limited, cost), and of the MCP server once it is launched (requests, clients, limited), open Sentry
  issues, the Anthropic usage page against the counters' cost.
- **Monthly:** Web Analytics (visits, referrers) next to the chat's `question:1` (how many conversations are started),
  Search Console (queries, indexing, Core Web Vitals).

## From a signal to a change

Counters say **that** something happens, not **what** was asked. A change follows the same path every time:

1. **Note it.** Write the signal down with the day it was seen, as a quality note in the working plan or an issue,
   with the numbers that show it (fields and days, never a visitor's text).
2. **Reproduce it on a preview.** Ask the questions that could cause it, as a visitor would, and read the answers
   and their `chat_turn` lines (for job match, paste synthetic descriptions with the same shape and read the
   `job_match` lines). The manual passes in [`chat-preview-test.md`](chat-preview-test.md) and
   [`job-match-preview-test.md`](job-match-preview-test.md) list what is already covered.
3. **Turn it into an evaluation case** before changing anything: the question, what a good answer must and must not
   do, and the CV facts it depends on (`dataFact`). The evaluations are described in `apps/web/README.md`
   ("Evaluations").
4. **Fix the right layer:**
   - the CV lacks a fact that a registered source holds → `packages/cv-data` (see its README), then a reseed with the
     deploy;
   - the tools return the fact but the answer misses it → the prompt or a tool's description in `packages/ai`, one
     change at a time, measured with the evaluations (one variable per change);
   - the answer is right but the page is hard to use → the UI, with its e2e and accessibility checks;
   - a limit or a setting is wrong → its constant, with the reason in the commit.
5. **Measure it.** Run the targeted cases first, then a full run for the baseline; compare pass rate, steps and cost
   per case with the previous baseline.
6. **Ship it and watch.** After the deploy, compare the same counters on the following days with the days before.

## Keeping the documentation in step

A finding that changes a rule changes its documentation in the same pull request:

- `CLAUDE.md`: the rule, for future work on the repository;
- [`chat.md`](chat.md): what a reader needs to know about the chat's behaviour,
  limits and measured numbers;
- an ADR in `adr/` when the decision is significant (a new ADR, never an edited one);
- this file, when a log field, a counter, a signal or a check changes; the [runbook](runbook.md), when a procedure
  changes;
- [`chat-preview-test.md`](chat-preview-test.md) or [`job-match-preview-test.md`](job-match-preview-test.md), when a
  new question or description belongs in the manual pass.

Spending limits are never written in this repository, here included: the console holds them, and a public figure
would tell an attacker how much spending takes the chat offline.
