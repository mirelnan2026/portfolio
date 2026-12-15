# Mirel Nan — Portfolio

**Live: [mirelnan.dev](https://mirelnan.dev)**

My portfolio as a Senior Frontend Engineer, built from my CV. An AI layer is being added on top: a chat that will
answer questions about my experience only from sourced data, a job-match tool, and an MCP server that exposes the
same tools to any AI client.

It is a small site on purpose built like a large product: a layered monorepo, a typed data model with provenance
for every claim, and accessibility, security and SEO rules enforced by tooling and CI rather than promised.

## Features

| Feature                                                                                                         | Status     |
| --------------------------------------------------------------------------------------------------------------- | ---------- |
| Portfolio page rendered from Postgres, light / dark / system themes, keyboard-first                             | ✅ live    |
| Experience timeline, skills with years from roles and projects, case studies                                    | ✅ live    |
| A skill filter with shareable links (`?skill=react`), section navigation, a share image                         | ✅ live    |
| **Ask about me** — a Claude chat grounded in the CV through tool use, with source links                         | ✅ live    |
| **Job match** — paste a job description, get requirement → evidence → match, weighted by the importance you set | ✅ live    |
| **MCP server** — the same CV tools for Claude and other AI assistants, added by URL                             | 🚧 planned |

## Architecture highlights

- **Modular monolith, layers with ports and adapters.** `domain` holds the model and the repository interfaces;
  `db` implements them with Drizzle; the apps wire everything in one composition root. Dependencies point inwards,
  and ESLint fails the build when an import crosses a layer
  ([ADR 0001](docs/adr/0001-monorepo-layout.md), [ADR 0002](docs/adr/0002-layered-architecture.md)). Inside the
  web app, each feature is one folder that owns its code; features never import each other, and shared folders never
  import a feature, checked by a tested ESLint rule
  ([ADR 0020](docs/adr/0020-feature-slices-and-one-way-dependencies.md)).
- **Every claim has a source.** Each record about me points to a registered source (the CV, a brief, a skills
  matrix), and the AI features answer only from that data
  ([ADR 0006](docs/adr/0006-content-sources-and-projects.md), [ADR 0008](docs/adr/0008-skills-matrix-source.md),
  [ADR 0009](docs/adr/0009-personal-projects-in-skill-years.md)).
- **Data is generated and tested, not hand-edited.** Skills and their links to roles are generated from the CV;
  content tests reject unknown references, unlinked skills and anything that looks like a phone number.
- **Static by default.** The page is prerendered at build time from the database and served from the CDN; at run
  time only the dynamic AI routes query it.
- **One set of AI tools.** The chat and the MCP server will share the same tool definitions (zod schema + handler).
  The MCP server will be a route of the web app, not a second app: a public, read-only endpoint any AI assistant can
  add by URL, reusing the site's rate limits and monitoring, and never calling a model, so it costs nothing to run
  ([ADR 0023](docs/adr/0023-mcp-server-as-a-route-in-the-web-app.md)). Besides the tools it offers the CV as one
  Markdown resource (the text of `/llms.txt`), a prompt that checks a job description against the CV with the
  client's own model, and, after each result, links to the places on the site that show it.
- **Job match as a fixed two-step chain, not an agent.** One call extracts the requirements from the pasted job
  description; a second judges them against the CV's evidence without ever seeing the description, so instructions
  hidden in it cannot reach the judgement. The server checks every evidence id, the page builds every link from the
  data, and the coverage bar and the summary are computed in the browser from the importance the visitor sets, not
  written by the model; its own rate limits, including one for all visitors together, keep it from taking the chat
  down with it
  ([ADR 0018](docs/adr/0018-job-match-as-a-two-step-chain.md)).
- **One shape for every AI feature.** The model sits behind a port in the feature's own terms (tests use a fake),
  the handler is a pipeline of named results that stops at the first failure, and a panel that waits for a request
  is driven by a tested reducer, so impossible states cannot be written
  ([ADR 0019](docs/adr/0019-application-patterns-for-the-ai-features.md)). Every step returns the same `Result`
  (a value, or the name of why there is none), and every AI feature has the same files, so reading one teaches the
  other.
- **Unreleased features ship nothing.** A feature that is not launched is behind a build-time flag, inlined at
  compile time, so a production build without it contains none of the feature's HTML or JavaScript; previews and CI
  build it and test it end to end. The AI features keep theirs (`CHAT_ENABLED`, `JOB_MATCH_ENABLED`) as kill
  switches
  ([ADR 0013](docs/adr/0013-build-time-feature-flags.md)). Debug tools, such as job match's "Copy debug data", are
  built everywhere but production, decided from `VERCEL_ENV` with nothing to set
  ([ADR 0021](docs/adr/0021-debug-tools-off-production.md)).

```
            ┌──────────────┐
            │    domain    │   model, zod schemas, repository interfaces — no I/O
            └──────▲───────┘
       ┌───────────┼────────────┐
┌──────┴─────┐ ┌───┴────┐ ┌─────┴────┐
│  cv-data   │ │   db   │ │    ai    │
└────────────┘ └───▲────┘ └────▲─────┘
                   │           │
            ┌──────┴───────────┴────────┐
            │ apps/web (site, API, MCP) │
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

The chat (live since 2026-12-01) answers only from the CV, through read-only tools over the database, and says
"not in the CV" otherwise.

- **Grounded:** the model answers only from what its tools return; years are rounded down, team work is never
  presented as owned, and each answer links to the records it names.
- **Checked before the model:** request size, question length and conversation length are limited, and the
  assistant's earlier answers are signed by the server, so a visitor cannot forge them
  ([ADR 0010](docs/adr/0010-signed-chat-turns.md)).
- **Bounded:** at most six model requests per question, rate limits per visitor and a daily one for all visitors
  together ([ADR 0022](docs/adr/0022-a-daily-limit-for-every-chat-visitor.md)), a spending limit outside the code
  and one variable that turns the chat off ([ADR 0017](docs/adr/0017-ai-feature-flags-as-kill-switches.md)).
- **Measured:** 55 evaluation cases graded by code, never by another model, each with a priority; every rule and
  setting was measured before it was kept. Baseline: Haiku 5.5 passes 240 of 240 runs.

The rules, the limits and every measurement behind them are in [`docs/chat.md`](docs/chat.md). The techniques
that improved the answers, across the AI features, are in [`docs/answer-quality.md`](docs/answer-quality.md), and
how their cost is kept low and bounded is in [`docs/ai-costs.md`](docs/ai-costs.md).

## Quality bars

**Accessibility — WCAG 2.2 AA, in both themes**

- ✅ `eslint-plugin-jsx-a11y` (strict) on every commit and in CI.
- ✅ A unit test checks the contrast of every colour pair the design uses, in light and dark.
- ✅ Skip link, visible focus that the sticky header never hides, reduced-motion and high-contrast support.
- ✅ End-to-end tests for the page's own rules: sections alternate their backgrounds, nothing scrolls sideways at
  320px, every link to a new tab says so, every show/hide control has a 24px target (44px on touch), and every card
  shares one surface. Each rule lives in one shared component (`Card`, `Disclosure`, `ExternalLink`).
- ✅ Error pages in the site's look, in both themes: focus starts at the heading, with "Try again" and a way home.
- ✅ Playwright + axe check every page against WCAG 2.2 AA in CI, in both themes, at desktop and phone sizes
  ([ADR 0004](docs/adr/0004-accessibility-wcag-2-2-aa.md)), and an [accessibility statement](https://mirelnan.dev/accessibility).

**Security — OWASP Top 10 and OWASP Top 10 for LLM applications**

- ✅ Security headers (HSTS, `nosniff`, Referrer-Policy, Permissions-Policy, no framing, Cross-Origin-Opener-Policy)
  from a tested function.
- ✅ A Content Security Policy that keeps the page static: same-origin only, no framing or plugins, inline scripts
  allowed because the prerendered page needs them ([ADR 0005](docs/adr/0005-security-baseline.md)).
- ✅ The app connects with a read-only database role; secrets are validated at startup and never echoed.
- ✅ CI with a frozen lockfile, `pnpm audit`, no install scripts, actions pinned to a commit SHA, read-only token; a
  pull request that changes only Markdown skips the database, build and browser tests, and still reports its check.
- ✅ CodeQL, Dependabot with a 7-day release age, secret scanning with push protection, a protected `main`.
- ✅ Rate limiting on the API routes, per client address, and a daily limit for all visitors together on both AI
  features (Upstash).
- ✅ Server error monitoring with Sentry, server side only and with no visitor data: no script in the page, no
  question, answer or address in any event ([ADR 0014](docs/adr/0014-error-monitoring-sentry.md)).
- ✅ Prompt-injection evaluations for the chat and job match, in English and Romanian, in every full evaluation run;
  the MCP server gets its own when it ships.

**SEO**

- ✅ Metadata generated from the data (the build fails if a title or description would be cut), one canonical
  origin, `robots.txt`, `sitemap.xml`, a real 404, previews never indexed.
- ✅ JSON-LD `ProfilePage`, a share image drawn from the data, `/llms.txt` for AI search
  ([ADR 0007](docs/adr/0007-seo-baseline.md)).

## Monitoring

The live site is watched without keeping any conversation: no question, answer or IP address is stored or logged.

- **Server log:** one line per chat question, with the tools that answered, the chips shown, the model requests,
  the time, the tokens and the cost; one line per job match analysis, with its outcome, the number of requirements,
  each call's time, the tokens and the cost (never the description).
- **Daily counters** in Redis, per environment: for the chat, the kind of each answer, how far conversations go,
  which records the chips link to; for job match, how requirements were matched, by importance and kind, and which
  records were cited; for both, visitors who left before the answer, rate limits reached, and the summed time and
  cost; for the MCP server (being built), the clients, the tool calls, the reads of its resource and prompt and the
  requests refused, added up in memory
  and written at most every 20 seconds, so a flood costs no more than a quiet day.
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
│  └─ web/                  Next.js site, API routes and the MCP endpoint (Vercel)
├─ packages/
│  ├─ domain/               Entities, zod schemas, repository interfaces, pure rules
│  ├─ cv-data/              The CV as typed data, plus the generators that keep it in sync
│  ├─ db/                   Drizzle schema, migrations, seed, repository implementations
│  └─ ai/                   Claude tools and prompts, shared by the chat and MCP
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
