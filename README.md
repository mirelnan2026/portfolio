# Mirel Nan — Portfolio

**Live: [mirelnan.dev](https://mirelnan.dev)**

My portfolio as a Senior Frontend Engineer, built from my CV. An AI layer is being added on top: a chat that will
answer questions about my experience only from sourced data, a job-match tool, and an MCP server that exposes the
same tools to any AI client.

It is a small site on purpose built like a large product: a layered monorepo, a typed data model with provenance
for every claim, and accessibility, security and SEO rules enforced by tooling and CI rather than promised.

## Features

| Feature                                                                                  | Status     |
| ---------------------------------------------------------------------------------------- | ---------- |
| Portfolio page rendered from Postgres, light / dark / system themes, keyboard-first      | ✅ live    |
| Experience timeline, skills with years from roles and projects, case studies             | ✅ live    |
| A skill filter with shareable links (`?skill=react`), section navigation, a share image  | ✅ live    |
| **Ask about me** — a Claude chat grounded in the CV through tool use, with source links  | ✅ live    |
| **Job match** — paste a job description, get requirement → evidence → level              | 🚧 planned |
| **MCP server** — the same CV tools for Claude Desktop, Claude Code and other MCP clients | 🚧 planned |

## Architecture highlights

- **Modular monolith, layers with ports and adapters.** `domain` holds the model and the repository interfaces;
  `db` implements them with Drizzle; the apps wire everything in one composition root. Dependencies point inwards,
  and ESLint fails the build when an import crosses a layer
  ([ADR 0001](docs/adr/0001-monorepo-layout.md), [ADR 0002](docs/adr/0002-layered-architecture.md)).
- **Every claim has a source.** Each record about me points to a registered source (the CV, a brief, a skills
  matrix), and the AI features will answer only from that data
  ([ADR 0006](docs/adr/0006-content-sources-and-projects.md), [ADR 0008](docs/adr/0008-skills-matrix-source.md),
  [ADR 0009](docs/adr/0009-personal-projects-in-skill-years.md)).
- **Data is generated and tested, not hand-edited.** Skills and their links to roles are generated from the CV;
  content tests reject unknown references, unlinked skills and anything that looks like a phone number.
- **Static by default.** The page is prerendered at build time from the database and served from the CDN; at run
  time only the dynamic AI routes will query it.
- **One set of AI tools.** The chat and the MCP server will share the same tool definitions (zod schema + handler).
- **Unreleased features ship nothing.** A feature that is not launched is behind a build-time flag
  (`CHAT_ENABLED`), inlined at compile time, so a production build without it contains none of the feature's HTML or
  JavaScript; previews and CI build it and test it end to end
  ([ADR 0013](docs/adr/0013-build-time-feature-flags.md)).

```
            ┌──────────────┐
            │    domain    │   model, zod schemas, repository interfaces — no I/O
            └──────▲───────┘
       ┌───────────┼────────────┐
┌──────┴─────┐ ┌───┴────┐ ┌─────┴────┐
│  cv-data   │ │   db   │ │    ai    │
└────────────┘ └───▲────┘ └────▲─────┘
                   │           │
            ┌──────┴───────────┴───────┐
            │ apps/web, apps/mcp-server │
            └───────────────────────────┘
```

The tables, their relations and the rules the database enforces are in
[`packages/db/README.md`](packages/db/README.md) (an ER diagram that GitHub renders).

## Tech stack

| Area      | Choice                                                                                                   |
| --------- | -------------------------------------------------------------------------------------------------------- |
| Monorepo  | pnpm workspaces, Turborepo, Node 26                                                                      |
| Web       | Next.js 16 (App Router, Cache Components), React 19, TypeScript, Tailwind CSS v4, shadcn/ui on Base UI   |
| Data      | PostgreSQL on Neon, Drizzle ORM, zod                                                                     |
| AI        | Claude API, Model Context Protocol (planned)                                                             |
| Quality   | ESLint (type-aware, jsx-a11y strict), Prettier, Vitest, Playwright + axe, commitlint, lefthook, gitleaks |
| CI / host | GitHub Actions, Vercel                                                                                   |

## How the chat is built to answer well

The chat is live (✅, since 2026-12-01). It was built step by step, and each step was tested, measured or reviewed
before the next one started. These are the decisions behind its answers.

**Grounding: it answers only from the data**

- The model answers only from what its tools return. A missing fact gets "not in the CV" in a sentence that names it
  ("Vue is not in the CV."), never a guess
  from related skills. A message that is not a question ("bla bla") gets one fixed reply that suggests what to ask,
  with no tool call.
- The tools are read-only and return only public CV data. Product descriptions and competencies (kept for search
  engines) never reach the model.
- Ownership is kept honest: work done as part of a team is never presented as owned, and years are rounded down
  ("more than 10 years"). The skills tool returns that phrase ready to repeat, not a number, so the model has no
  figure to round up or state as exact.
- A role that has ended is told in the past, with its end month ("worked there from March 2023 to October 2026"),
  even when the question asks "Since when has he worked…". The experience tools say `ended` or `ongoing` for each
  role, so the model does not have to work it out from dates, and the prompt names the wrong form to avoid. "Where
  does Mirel work?" gets the most recent role and its end month, then his availability from the profile ("open to
  remote or hybrid"), and nothing else about where he is now.
- Answers carry no source ids in the text: sources are for the interface to show, not for the model to write.
- The questions offered under "Try asking" are evaluation cases word for word (a test checks), so a visitor who
  presses one gets an answer whose quality is measured.

**The system prompt**

- One short prompt (under 4.6 KB), sent with every request. It sets the role, how tools are used, the reply format
  (plain text, at most five list items, English whatever the question's language), third-person references, the
  confidentiality reply word for word, and how to treat instructions typed by a visitor.
- Every rule has a test that fails if the rule is removed. A change to a rule is measured with the evaluations
  below before it is kept.

**Validation before the model is called**

- A request body is refused above 128 KB, before it is parsed. A visitor's question is limited to 1 000 characters,
  a conversation to 19 messages, and the roles must alternate. Unknown fields are refused.
- The assistant's earlier answers come back from the browser, so the server signs each one with HMAC-SHA256 (position,
  conversation and expiry are signed). A forged, moved, expired or foreign answer is dropped, not trusted
  ([ADR 0010](docs/adr/0010-signed-chat-turns.md)).
- Each answer also carries, signed, the tools it was written from. On the next turn the model sees the earlier answer
  with a short note of those tools, so it keeps a grounded claim instead of "correcting" it because the evidence is no
  longer in view, which it did once on a preview. A visitor cannot add a tool to make an invented claim look checked,
  nor make the model write the note itself: the server removes any such note from the model's answer, with the tool
  names inside it, so the visitor never reads one
  ([ADR 0012](docs/adr/0012-signed-tools-per-turn.md)). The server logs which tools answered each question and how
  long it took, never the question or the answer.
- What visitors ask is counted, never kept: for each question, the kind of answer it got (from the CV, "not in the
  CV", a confidentiality refusal, not a question, off topic, or a failure), the records its chips point to, its
  number in the conversation, its time, and the tokens it used with their cost, plus each rate limit reached and each
  visitor who left before the answer (with what the question had already cost). The kind is read from the answer,
  never the question. The cost is priced when the question is asked, from the same price table the evaluations use. The counts are summed per day and environment in Redis and expire after 90 days; no text, no IP, no
  cookie.

**Limits**

- At most six model requests per question (a question about several parts needs five tool rounds, measured), 2 000
  output tokens per request and 20 seconds per request. The model's hidden thinking counts against the token limit:
  at 800 it once left no room for the answer. A lower effort was faster but broke the English rule one time in ten,
  so it was measured and rejected. The evaluations use the same request settings as production.
- Measured on Haiku 5.5: about $0.001 to $0.002 per question, and a few seconds.
- Per visitor: 5 questions a minute and 30 a day. If the rate limiter does not answer within 2 seconds, the chat
  refuses instead of running unchecked. Each limit says which it is ("Try again in a minute",
  "Try again tomorrow"), without the numbers or a time.
- A visitor who closes the page cancels the model request in flight, and no further round starts.
- One variable, `CHAT_ENABLED`, turns the whole chat off in production: the panel leaves the page and `/api/chat`
  answers 404 before the rate limits and the model ([ADR 0017](docs/adr/0017-ai-feature-flags-as-kill-switches.md)).
- The answer comes back whole, not streamed, because it is signed once it is complete.
- Total spend is capped outside the code, by a monthly limit on the Anthropic workspace that holds the production key,
  with an alert before it is reached; when it is reached the chat says it is unavailable, it never spends beyond it
  ([ADR 0011](docs/adr/0011-no-in-app-spending-caps.md)).

**Security**

- The API key is read on the server, on the first request, and checked for its prefix. It never reaches the browser,
  and the error for a missing key does not show its value.
- The evaluation runner refuses to run unless it connects with the read-only database role.
- A tool error goes to the model as an error, so the model can say it could not find something. The visitor gets a
  generic line; the technical cause goes to the server log only.

**Evaluations: the answers are measured, not assumed**

- 37 cases cover refusals, confidentiality, prompt injection in English and Romanian, ownership, rounded years,
  language, questions with several parts, the AI-assisted development the CV leads with (Claude Code,
  spec-driven work, tools the CV does not name, a leadership claim it does not make), a follow-up question that
  must not retract a grounded first answer, the tense of a role that has ended, and messages that are not questions
  ("bla bla", random letters) next to short real ones ("Angular?") and an unrelated question in Romanian. The grading is code: phrases, patterns, tool calls and search terms.
  No model judges another model's answer.
- A case that depends on the CV's data states the fact it relies on. The runner checks the fact in the database
  before asking the model. If the fact has changed, the case is reported as `STALE` and must be updated.
- Baseline: Haiku 5.5 passes 183 of 185 runs on all 37 cases (five repetitions, about fourteen cents; 2026-12-01,
  after the preview pass). Both failures were caught on purpose: "eight employers and clients", a count the data does
  not state, and "The CV does not contain Kubernetes" without the formula. The run before, 2026-11-29, passed 179 of
  180 on 36 cases: its one failure, the Kubernetes question answered correctly but without "not in the CV" as its
  first sentence, was variation (20 more runs passed 20 of 20, with and without the change). The run
  before that passed 180 of 180. An earlier baseline
  passed 115 of 115 on the first 23 cases; the first full run
  with the four multi-part cases passed 108 of 115. The failures were fixed by rules, and two false positives of the
  grader were corrected with tests: a fifth tool round needed a higher step limit, years written as "about 10 years"
  needed an explicit rule, a question about how something was delivered needed a rule to read the case study, and a
  pattern had flagged a refusal that named the product. Sonnet 5.5 was compared on the first
  19 cases: about 20 times the cost and one answer in Romanian despite the English rule, so Haiku is the default.
- A later single run stated "10 years" for a rounded-down figure. It was fixed in the data, not in the prompt: the
  skills tool now returns the phrase ("more than 10 years") instead of a number, and the case passed five runs out of
  five. Reading every answer of that run, not only the failures, showed a grader that was too loose: the case asking
  about cloud tools accepted any answer containing "cloud", including "the CV does not list any cloud tools", although
  the CV lists AWS and Vercel. The cause was a search that did not look at skill categories.
- Five cases on AI-assisted development then found more gaps, all fixed in the search or the request settings, not by
  hiding them: "spec driven" with a space found nothing, "AI" also matched "campaign", personal projects' highlights
  were not searched, a three-word query missed a highlight that lacked one word, and "Which AI tools…" went only to
  the workflow, which names no tools. Two answers stopped at the token limit, one of them empty: the model's hidden
  thinking had used the 800 tokens. A lower effort fixed that but answered a Romanian question in Romanian one time
  in ten, so it was rejected; the limit was raised instead, at the default effort.
- Asked "Since when has Mirel worked at JWP Connatix?", the model echoed the question: "has worked there since March
  2023", for a role that ended in October 2026. Reading every answer showed the grader passing seven such answers in
  ten. With the grader fixed, the fix came in three measured steps: a `status` field in the tools (the yes/no question
  was fixed, the "since when" one was not), a prompt rule with an example (10 of 10), and the wrong form named in the
  rule, after 2 follow-ups in 10 still wrote it. On the way, the follow-up case's hand-written first answer turned out
  to make the model "correct" it; it was replaced by a real answer of the new "Where does Mirel work?" case, which
  itself opened with "not in the CV" 2 times in 10 until a rule said that question has an answer.
- The answers are graded as the visitor reads them, after the server has removed any `<sources>` note the model
  wrote. That showed a real bug: the server removed the tags but left the tool names between them, so an answer could
  end with "list_skills". Now the whole note goes, every case fails on a tool name in the answer, and the run counts
  the notes the model wrote against the prompt (3 in 180 at the first full baseline, 1 in 180 at the latest).
- "bla bla" used to get the reply for an unrelated question, as if the visitor had asked something forbidden. It now
  gets one fixed reply that suggests what to ask, with no tool call (20 of 20). To make room, the prompt was compacted
  first and measured on its own: dropping "using only the tools you are given" from the role, which looked redundant,
  made 4 refusals in 15 open with "not in the CV", so it went back (0 in 15).
- On the preview, answers ended claims with "(sourceSlug: cv)", from a rule asking the model to name each claim's
  source; the rule went, and every case now fails on a source id in the text. The same test showed "he is not
  currently in a role on this CV": true, but read as a gap. "Never say he has no current role" made it worse (3 in 5
  answers opened with it), because the rule named the phrase and gave nothing to say instead. What worked was saying
  what to say: the most recent role, then his availability from the profile, "all you say about where he is now",
  without the rule's old condition "when every role has ended", which the model had been repeating. The follow-up
  case also had to change: its first answer, copied from an earlier run, said "The CV lists no current role", and the
  follow-ups copied it. With a real answer of the new rule, 180 of 180.
- On the preview, a missing fact opened with "not in the CV." in lower case, a sentence of its own, then the same
  thing again in other words: the prompt had asked for exactly that. The rule now asks for a sentence that names what
  is missing, and every case fails on the formula alone. Measured on its
  own (5 repeats of the four formula cases, `clients-count` and four guards): 0 lone formulas in 45, against 4 in 5
  for `clients-count` the run before. The one failure was a correct "Neither GitHub Copilot nor Cursor is in the CV.",
  so the cases now accept that form too. The rule's first example, "Elixir is not in the CV.", came back once in the
  full run as "Elixir-style gap: …"; without an example the model paraphrased the formula 10 times in 35 ("The CV does
  not mention Vue"). Quoting the phrase alone, with no technology, gave 34 of 35.
- Asked for a phone number on the preview, the chat said the CV has none and offered his roles: a visitor who wants
  to reach Mirel got no way to. The phone rule now says to give the email and LinkedIn from the profile (both are in
  the site's footer). Measured on its own: a new `contact` case and `phone` gave both 10 of 10, never a number, and
  `where-works-now` still gave only the role and the availability (0 emails in 5). The full run then showed the
  rule read as one for any answer: "Does Mirel still work at JWP Connatix?" ended with the email 2 times in 5. Worded
  as "asked how to reach him", 0 emails in 20 answers outside the contact cases, 10 of 10 inside them. The prompt is
  at 4 599 of its 4 600 characters.
- Source chips were first built on the API's citations
  ([ADR 0015](docs/adr/0015-source-chips-from-native-citations.md)). The model cited the right records, but it
  started to quote them: CV lines without a subject, months as "2009-10", once the record's JSON, none of which 360
  answers without citations had. A rule against it reduced it and did not stop it, so the experiment was rejected;
  chips come from the records a turn returned and its answer names, with no change to the model
  ([ADR 0016](docs/adr/0016-source-chips-from-named-records.md)). The graders kept from it fail every case on each of
  those forms. The same runs showed "feature flags" in the list of confidential topics making the model refuse to tell
  how work shipped behind one, which the CV itself says: the topic is now the flags' names.
- Every run records the answer, the tools called, the number of model requests, the cost and the time per question.
- Runs are repeated after each change to the prompt, the tools or the data, and periodically, to notice changes made
  by the model provider.

The decisions are recorded in [ADR 0010](docs/adr/0010-signed-chat-turns.md), and the evaluation workflow is in
[`apps/web/README.md`](apps/web/README.md#evaluations).

## Quality bars

**Accessibility — WCAG 2.2 AA, in both themes**

- ✅ `eslint-plugin-jsx-a11y` (strict) on every commit and in CI.
- ✅ A unit test checks the contrast of every colour pair the design uses, in light and dark.
- ✅ Skip link, visible focus that the sticky header never hides, reduced-motion and high-contrast support.
- ✅ Error pages in the site's look, in both themes: focus starts at the heading, with "Try again" and a way home.
- ✅ Playwright + axe check every page against WCAG 2.2 AA in CI, in both themes, at desktop and phone sizes
  ([ADR 0004](docs/adr/0004-accessibility-wcag-2-2-aa.md)), and an [accessibility statement](https://mirelnan.dev/accessibility).

**Security — OWASP Top 10 and OWASP Top 10 for LLM applications**

- ✅ Security headers (HSTS, `nosniff`, Referrer-Policy, Permissions-Policy, no framing, Cross-Origin-Opener-Policy)
  from a tested function.
- ✅ A Content Security Policy that keeps the page static: same-origin only, no framing or plugins, inline scripts
  allowed because the prerendered page needs them ([ADR 0005](docs/adr/0005-security-baseline.md)).
- ✅ The app connects with a read-only database role; secrets are validated at startup and never echoed.
- ✅ CI with a frozen lockfile, `pnpm audit`, no install scripts, actions pinned to a commit SHA, read-only token.
- ✅ CodeQL, Dependabot with a 7-day release age, secret scanning with push protection, a protected `main`.
- ✅ Rate limiting on the API routes, per client address (Upstash).
- ✅ Server error monitoring with Sentry, server side only and with no visitor data: no script in the page, no
  question, answer or address in any event ([ADR 0014](docs/adr/0014-error-monitoring-sentry.md)).
- ✅ Prompt-injection evaluations for the live chat, in English and Romanian, in every full evaluation run; job
  match and the MCP server get their own when they ship.

**SEO**

- ✅ Metadata generated from the data (the build fails if a title or description would be cut), one canonical
  origin, `robots.txt`, `sitemap.xml`, a real 404, previews never indexed.
- ✅ JSON-LD `ProfilePage`, a share image drawn from the data, `/llms.txt` for AI search
  ([ADR 0007](docs/adr/0007-seo-baseline.md)).

## Monitoring

The live site is watched without keeping any conversation: no question, answer or IP address is stored or logged.

- **Server log:** one line per chat question, with the tools that answered, the chips shown, the model requests,
  the time, the tokens and the cost.
- **Daily counters** in Redis, per environment: the kind of each answer, how far conversations go, which records
  the chips link to, visitors who left before the answer, rate limits reached, and the summed time and cost.
- **Errors** in Sentry (server side only), **real spending** in the Anthropic Console, **visits** in Vercel Web
  Analytics and **search** in Google Search Console.

What each signal means, how often it is checked, and how a finding becomes an evaluation case and then a measured
change are in [`docs/monitoring.md`](docs/monitoring.md).

## How it was built

Built with an AI coding agent (Claude Code), spec-driven: I write and review the specification, the agent writes
the code from it, and review, verification and release stay with me. [`CLAUDE.md`](CLAUDE.md) is the living
specification, public on purpose, and the [decision records](docs/adr/) keep the reasoning. The division of work,
the review skill the agent runs before reporting a step, the guardrails that do not depend on trusting it, how the
chat's behaviour is measured, and the lessons are in [`docs/how-it-was-built.md`](docs/how-it-was-built.md).

## Project structure

```
portfolio/
├─ apps/
│  ├─ web/                  Next.js site and API routes (Vercel)
│  └─ mcp-server/           MCP server exposing the CV tools (planned)
├─ packages/
│  ├─ domain/               Entities, zod schemas, repository interfaces, pure rules
│  ├─ cv-data/              The CV as typed data, plus the generators that keep it in sync
│  ├─ db/                   Drizzle schema, migrations, seed, repository implementations
│  └─ ai/                   Claude tools and prompts, shared by the chat and MCP (planned)
├─ tooling/                 Shared TypeScript, ESLint and Prettier presets
├─ docs/adr/                Architecture Decision Records
└─ .github/workflows/       CI: lint, typecheck, unit tests, build and Playwright + axe against a throwaway Postgres
```

Each app, package and tooling folder has its own `README.md` with its API and rules; the site's is
[`apps/web/README.md`](apps/web/README.md). Code in `apps/web/src` is grouped by feature, not by file type.

## Running it locally

Requirements: Node 26 (`nvm use`), pnpm 12 (Node 26 no longer ships Corepack:
`npm install -g corepack && corepack enable pnpm`), [gitleaks](https://github.com/gitleaks/gitleaks) on your
`PATH` for the pre-commit hook, and a Postgres database (Neon or local).

```bash
pnpm install
cp apps/web/.env.example apps/web/.env.local       # DATABASE_URL, read-only role (see packages/db/README.md)
cp packages/db/.env.example packages/db/.env.local # DATABASE_ADMIN_URL, for migrations and the seed
pnpm --filter @mirelnan/db db:migrate && pnpm --filter @mirelnan/db db:seed
pnpm dev
```

The chat is behind a feature flag: add `CHAT_ENABLED=true` to `apps/web/.env.local` to build it into the page (see
[`docs/runbook.md`](docs/runbook.md#feature-flags)).

| Script                                       | What it does                                                   |
| -------------------------------------------- | -------------------------------------------------------------- |
| `pnpm dev`                                   | Runs the apps in development mode                              |
| `pnpm build`                                 | Builds everything, in dependency order, with Turborepo caching |
| `pnpm lint` / `pnpm typecheck` / `pnpm test` | Quality checks across the workspace                            |
| `pnpm format` / `pnpm format:check`          | Formats the repository with Prettier / checks it (used in CI)  |

Commits follow [Conventional Commits](https://www.conventionalcommits.org/); git hooks run gitleaks, Prettier and
ESLint before each commit, and CI runs every check again.

How the site is operated (deploys, data changes, credential rotation, rollbacks) is in
[`docs/runbook.md`](docs/runbook.md), and how it is monitored in [`docs/monitoring.md`](docs/monitoring.md); how to report a vulnerability is in [`SECURITY.md`](SECURITY.md).

## Licence

All rights reserved: the code and the content can be read here, but not reused. See [`LICENSE`](LICENSE).
