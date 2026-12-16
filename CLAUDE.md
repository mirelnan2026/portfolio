# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Working in this repo

Per-machine instructions (how the owner and Claude split the work, how explanations are written, local paths and
the private content denylist) live in `CLAUDE.local.md`, which is git-ignored and loads right after this file.
Follow both; where they differ, `CLAUDE.local.md` wins.

- **Commits:** Conventional Commits (commitlint: header ≤ 72 characters, scopes = the packages + `tooling`, `ci`,
  `deps`). One coherent step or feature per commit; stage exact paths (`git add <paths>`, never `git add .`);
  empty placeholder files are committed with the step that fills them.
- **Branches and pull requests:** a push to `main` is a production deploy, so every step gets its own branch
  (`feat/<step>`, `fix/<what>`); commits and pushes go there as often as needed (each push builds a protected
  Vercel preview; CI runs on pull requests and on `main`, so a branch gets it once its pull request, a draft
  included, is open); a pull request into `main` is merged only after the preview looks right and CI is green,
  and the merge deploys. A GitHub ruleset on `main` enforces it: no deletion, no force push, linear history, changes
  only through a pull request (0 approvals, squash only), required checks `Lint, typecheck, test, build` (CI) and
  `Vercel`, branch up to date with `main`. Repo settings: squash merging only with the pull request title as the
  message; head branches deleted after merge.
- **Every folder in `packages/` and `tooling/` has a `README.md`** (what it is, its public API or presets, the
  rules it holds); `apps/web/README.md` (structure, data flow, environment, design rules, scripts) follows the same
  rule. A change to a package's API, structure, presets or rules updates its README in the same commit.
- **`docs/chat.md`** ("How the chat is built to answer well") holds the chat's rules, limits and every measurement
  behind them (baselines, what each change fixed or broke); the root README keeps a short summary of it ("How the
  chat is built to answer well", four bullets and the baseline) and links there. A change to the chat's quality,
  safety or limits updates `docs/chat.md`, and the README summary when a bullet or the baseline changes.
- **`docs/answer-quality.md`** (the techniques that improved the AI features' answers, each with its measurement)
  and **`docs/ai-costs.md`** (how the cost of the AI features and their evaluations is kept low and bounded) are
  cross-feature summaries; `docs/chat.md` and the ADRs keep the details. A new technique, a measured lesson, a
  changed limit, model, effort or evaluation cost rule updates them in the same change. Never a spending limit in them.
- **`docs/how-it-was-built.md`** is the public account of the workflow (spec-driven steps, division of work, the
  review skill, guardrails, how the chat is measured, lessons), summarised in the root README's "How it was built".
  Update it when the way of working changes. Public only: no private paths, client names, excluded topics, spending
  amounts or account details.
- **Keep `CLAUDE.md` and `README.md` in sync with decisions.** Whenever an architecture, tooling, convention,
  security or accessibility decision is made or changed, update both in the same step: `CLAUDE.md` (rules for
  future sessions) and `README.md` (what a reader or contributor needs). Significant decisions also get an ADR in
  `docs/adr/` (`NNNN-kebab-title.md`; Status, Date, Context, Decision, Alternatives considered, Consequences with +
  and −). ADRs are immutable: a changed decision gets a new ADR with `Supersedes: [NNNN…](…)`, and the old one only
  has its status changed to `Superseded by [NNNN…](…)`. Numbers are never reused. `CLAUDE.md` holds the rules and
  points to the ADR for the reasoning; do not repeat an ADR here.

## What this is

Personal portfolio for Mirel Nan (Senior Frontend Engineer), built from the CV, plus an "Ask about me" chat with
Claude using tool use (must never invent experience), a job-match feature with structured output, and an MCP server
exposing the CV. Stages: 0 foundation + portfolio page → 1 Claude API → 2 tool use + structured output → 3 MCP →
5 search over the project's documentation (stage 4, Claude Code commands, hooks and a review Action, and the MCP
server's stdio entry were dropped by the owner on 2026-12-15). The site itself is a personal project in `cv-data` (`portfolio`, source `portfolio-brief`).
Domain `mirelnan.dev` (DNS at the registrar: `A @` and `CNAME www` from Vercel; `www` and `http://` 308-redirect to
`https://mirelnan.dev`; `.dev` is HTTPS-only via HSTS preload).
The repository is public, but **all rights reserved** (`LICENSE`): code and content may be read, not reused. The
public `README.md` is written for engineers and hiring managers (what the site does, the live link, features with
their real status, architecture highlights); keep each status honest (✅ only when it is live).

## Architecture

**Modular monolith** with a single style: layers with ports and adapters ([ADR 0001](docs/adr/0001-monorepo-layout.md),
[0002](docs/adr/0002-layered-architecture.md)). One repo, one data model, one database, shipped as one app (the MCP server is a route of it,
[ADR 0023](docs/adr/0023-mcp-server-as-a-route-in-the-web-app.md)). `domain`
holds the model and the ports (repository interfaces); `db` is the outbound adapter; `ai` holds the use cases (Claude
tools); `apps/*` are inbound adapters (HTTP, MCP) plus the composition root. Inside each package the folder layout
fits its role (domain by role, db by tool, ai by capability, web by feature); the package template and the dependency
rule are the same everywhere. Not microservices: split a part out only if it needs its own scaling, deploy cadence
or data.

pnpm workspaces + Turborepo. `apps/` = deployables, `packages/` = libraries, `tooling/` = shared config.

```
apps/web           @mirelnan/web         Next.js App Router, React, TS, Tailwind v4, shadcn/ui (Vercel); MCP at /api/mcp
packages/domain    @mirelnan/domain      entities + zod schemas, repository interfaces, pure rules. No I/O.
packages/cv-data   @mirelnan/cv-data     cv.ts — single source of truth for CV content (used by seed only)
packages/db        @mirelnan/db          Drizzle schema, Postgres client, migrations, seed, repository implementations
packages/ai        @mirelnan/ai          tool definitions, prompts, job-match (stage 1+)
tooling/*          @mirelnan/tsconfig, @mirelnan/eslint-config, @mirelnan/prettier-config
docs/adr           Architecture Decision Records
```

Dependency direction (one way only): `domain` ← `cv-data`, `db`, `ai` ← `apps/*`.

- Apps never import `drizzle-orm`, `pg` or `@mirelnan/cv-data`; they use repository interfaces from `domain`, wired in
  `apps/web/src/server/container.ts` (composition root). Enforced by `no-restricted-imports` in
  `@mirelnan/eslint-config/next`.
- `apps/web` data flow: `server/env.ts` validates `DATABASE_URL` with zod (the error names the variable, never its
  value); `server/container.ts` (`server-only`) opens one module-scoped pool with `connectToPostgres`, passes it to
  `attachDatabasePool` from `@vercel/functions` (releases idle clients before Fluid compute suspends; a no-op
  elsewhere) and exports `repositories`; `features/<feature>/queries.ts` (`server-only`) wraps each read in
  `"use cache"` + `cacheLife("max")`. Pages are prerendered at build from the database: the CV changes only through a
  reseed, which ships with a deploy. **The routes that read the CV at request time** (chat, job match, MCP) take
  `cachedRepositories` from the container instead (`server/cached-repositories.ts`, `cachedReads`; owner decision,
  2026-12-14, MCP step 2): the same ports, each read kept per server instance, calls in flight sharing one read, a
  failed read never kept, a `structuredClone` for every caller, at most 100 results per method (slugs can come from a
  visitor). Not `"use cache"` there: in a serverless route handler its in-memory entries are not guaranteed to outlive
  the request, and some hosts do not store them at runtime (the installed Next docs). `next build` needs `DATABASE_URL` (turbo.json declares it in `env` and hashes
  `.env*.local`), so CI needs a database for the build. No `transpilePackages`: Turbopack compiles workspace packages.
- Packages expose only what is listed in `exports` in their `package.json` (no deep imports).
- Modules touching the DB or secrets import `server-only`.
- **Page sections** (page redesign, 2026-12-04): `app/page.tsx` wraps every section of the home page, the hero
  included, in `PageSection` (`components/layout/page-section.tsx`, shared with /job-match): the full-width background
  (`tone`, `plain` or `band`, alternating from the hero down: plain, band, plain…), the vertical space (56px, 96px
  from `md`) and the 1040px container. **Order** (owner decision, 2026-12-15, chosen from full-page mocks): hero,
  Highlights, How I work, Skills, Experience, Education and Languages, Case studies, then For developers (behind
  `MCP_ENABLED`, not part of the CV, so the last two areas before the black footer are not both plain); the header's
  links follow it (`features/portfolio/sections.ts`, For developers has none). The sections know nothing of their tone; each keeps its own `<section>`,
  `id` and heading inside the container, so anchors land on the heading and a focused section's outline stays on
  screen. No `100vw` (it counts the scrollbar and scrolls sideways); a section that renders nothing leaves no
  empty band (`has-[>div:empty]:hidden`). Anything drawn as a card on a band (highlights, How I work, the skill
  buttons and panel) uses `background`.
- **Shared components** (owner rule, 2026-12-04): a structure repeated at least 3 times becomes a shared component
  in `components/` (so layout pieces can use it too). It has **at most 3 variants of appearance** (colour, tone,
  border, size; raised from 2 by the owner the same day); position, margin and padding are never variants on their own:
  padding is fixed inside, placement comes from the parent (`className` merged with `cn`, or the parent's gap). A
  fourth variant means a second component. Padding changes only with a **density** variant (`size: "default" |
"compact"`), which changes padding, gap and title size together, and only once a second density really exists (a
  list of small cards, say): equal inner spacing is what makes cards read as one kind of object and keeps text
  aligned across sections, and free padding drifted to 16/20/24px before `Card`. shadcn's primitives
  in `components/ui/` (`Button`'s variants) are exempt. `components/card.tsx` is the one card surface (`rounded-xl`,
  border, `background`, 20px padding, `data-slot="card"`, no variants): the element comes from `as` (`article`,
  `li`, `div`, `aside`), so each card keeps its meaning; its `className` is for layout and placement only (flex, gap,
  height, grid position, display, sticky; owner decision, 2026-12-04), never colour, border or padding. `Disclosure`
  and `ExternalLink` take no `className`, only their variants; an e2e test checks every card's background and padding in
  both themes. `components/disclosure.tsx` is every "Show all / Show fewer" toggle (the timeline's highlights, the
  skills by category, each case study): a native `<details>` whose summary reads `closedLabel` or `openLabel`, two
  tones (`default`, `muted`), `ref` for the callers that open it from code, `data-slot="disclosure"`, the content's
  spacing left to the caller. The labels follow their own `<details>` (`[[open]>summary>&]:`), never `group-open`,
  which matches any open ancestor (a closed disclosure inside an open one read "Show less"). "Earlier experience" stays
  a plain `<details>`: one label in 16px, a different structure.
- `apps/web/src`: `app/` is routing only; feature code lives in `features/<feature>/`; shadcn components in
  `components/ui/`. **Where a shared component lives** (owner decision, 2026-12-07), by one test: take it away and
  see what the page loses. If the placement breaks (where content sits, how much room it has, the frame around it),
  it goes in `components/layout/`: the site's frame (`SiteHeader`, `SectionNav`, `ThemeToggle`, `SkipLink`,
  `SiteFooter`; the frame's own controls stay with it) and the page's structure (`PageSection`). If an object
  disappears (a card, a link, a title, a toggle), it goes in the root of `components/`: `Card` is the object placed,
  never the placement, so it is not layout; nor is `SectionHeading` (text). No atomic-design or per-kind folders;
  the root is split by its largest kind only past about 12 files. Layout components never import from `features/`;
  they get plain props. **Feature slices, one-way dependencies** ([ADR 0020](docs/adr/0020-feature-slices-and-one-way-dependencies.md)):
  `app` → `features/<x>` → `components` / `server` / `lib` → packages. A feature owns all its code, its server code
  included (contract, handler, counters); a feature never imports another (what two need moves down: the price table
  is `server/model-pricing.ts`; what a page combines, `app/` passes through a slot); `components/` and `lib/` never
  import a feature, and `server/` will not once the chat's first refactor moves `chat-stats.ts` and
  `chat-turn-signature.ts` into `features/chat/`. `server/` is shared server infrastructure, `lib/` runs on both
  sides. Each AI feature has a `contract.ts` (response, error body, failures by name, what is counted). Shared only at
  the second or third real use. Checked by `sliceBoundaries` from `@mirelnan/eslint-config/slice-boundaries`, wired
  in `apps/web/eslint.config.js` (one `@typescript-eslint/no-restricted-imports` block per folder in `src/features`,
  read when ESLint starts, plus one for `components/` and `lib/`; type imports and re-exports included, and
  `no-restricted-syntax` for a dynamic `import()`), tested by `apps/web/eslint.boundaries.test.ts` on probe imports.
  Feature names are not reused as subfolder names (relative imports are matched by text). No barrels, base classes,
  DI container or per-layer folders inside a feature. **`packages/ai` follows the same rule** with one folder per
  capability (`chat/`, `job-match/`, `cv-tools/`), each holding its prompts (no `prompts/` folder: a prompt changes
  with its schema and checks), and `shared/` for what two use (`tenure-phrase.ts`, `fluent-levels.ts`); checked by the same
  `sliceBoundaries` in its `eslint.config.js`, tested by `src/slice-boundaries.test.ts`; the recipe for a new
  capability is in its README.
- AI tools are shared by the chat and the MCP server: defined once in `@mirelnan/ai`.
- **MCP server** ([ADR 0023](docs/adr/0023-mcp-server-as-a-route-in-the-web-app.md), superseding 0001 in part; stage 3,
  launched 2026-12-15: the server, its route, its counters, the resource, the prompt, the `/mcp` page and the home
  page's For developers section, behind `MCP_ENABLED`, on in CI, Preview and Production): a route of `apps/web`, `/api/mcp`, the feature slice `features/mcp/`; no `apps/mcp-server`.
  Stateless Streamable HTTP, public with no auth, read-only: the CV tools through `runCvTool`, the site summary as a
  resource, fit for a role only as the `assess_fit` prompt run by the client's model. It never calls a model and
  never exposes job match. `features/mcp/server.ts` (`createMcpServer(deps)`, one per request) registers the chat's
  eight tools with its descriptions and zod input schemas (`cvToolInputSchemas`), read-only annotations, the answer as
  JSON text; a tool error is a fixed word (`not_found`, `unavailable` for a failed read, which is reported), never an
  error's message, since the SDK would send a thrown one to the client. **Links after a result** (owner decision,
  2026-12-15, ADR 0023's resource-and-prompt amendment): a result that returned roles, skills, case studies or the
  working method is followed by a second text block, `{"links":[{label,url}]}`, at most 10, absolute
  (`https://mirelnan.dev/#…`), from `returnedSources` (`@mirelnan/ai`: every record returned, no answer to match) and
  `lib/source-links.ts` (shared with the chat's chips); the result's JSON is unchanged; `get_profile` gets none and
  reads no names; a failed read of the names costs the links, never the result (reported). **`cv://summary`**
  (`text/markdown`): `siteSummary` from `features/portfolio/llms.ts` (the text of `/llms.txt`, so the two cannot
  differ), built by the route over the server's own cached reads and passed in as `summary` (features do not import
  each other); a failed read is a `ProtocolError` "unavailable", reported. **`assess_fit`** (owner decision,
  2026-12-15: job match's rules), `features/mcp/assess-fit.ts`: one argument, `job_description` (trimmed, 200 to
  10 000 characters, job match's limits; 1 until 2026-12-15, when Claude Code passed a pasted description as its first
  word: the page tells Claude Code users to paste it into a message), returned in `<job_description>` tags as data, with the rules: requirements required or nice to
  have, what a CV cannot show left for the interview, Strong / Partial / Missing from the tools only, years from
  `list_skills`' tenure, owned only when the tools say so, evidence cited with its link, a table, no percentage or
  score. It reads nothing; the client's model runs the tools. **The `/mcp` page** (owner decision, 2026-12-15: a page
  of documentation; its link "MCP server" in the footer after "Accessibility", passed by the root layout through
  `SiteFooter`'s `pages` behind the flag, moved there from the header the same day: with two page links the header's
  inline row no longer fit): `app/mcp/page.tsx` behind `MCP_ENABLED` (a ternary,
  `notFound()` off; metadata and the sitemap entry behind the same comparison), `features/mcp/components/mcp-guide.tsx`
  (the address, example questions, each client's setup, the reference, limits and privacy). The
  reference is never written by hand: the tools come from `cvToolDefinitions` through `toolReference`
  (`features/mcp/reference.ts`), the resource, the prompt, the server's name and the address from
  `features/mcp/catalog.ts`, the same constants the server registers. Each client's steps were checked against its
  own documentation (2026-12-15: Claude Code, VS Code's Copilot `mcpServers`); a client not checked is not named
  ("Another client: add a remote server by its URL"). **Only clients that connect from the visitor's machine are set
  out** (owner decision, 2026-12-15, ADR 0023's clients amendment: a few features that work well, scaled later):
  Claude's custom connectors and ChatGPT connect from their provider's cloud, where everyone shares one address and its
  limits, so the page and the card name Claude Code and VS Code only and say that a cloud client reaches the limits
  sooner; higher limits for Anthropic's published ranges are the next step if `client:claude` and `limited:*` ask.
  **For developers** (owner decision, 2026-12-15: the hero stays for recruiters; "Under the hood"
  rejected as a name): the home page's last section, right before the footer, on the band, behind `MCP_ENABLED`
  (a false build has none of it), not in the header's section links; `features/portfolio/components/for-developers.tsx`
  is a grid of `LinkCard`s: the MCP server's card (`features/mcp/components/mcp-card.tsx`, passed through `children`
  by `app/page.tsx`) and "Source code on GitHub" (`CodeXml` icon, kept over GitHub's logo by the owner), its link the
  "This portfolio" case study's own `url` (no card without it), in a new tab; the project-docs search (stage 5) is
  its third card. Code blocks wrap (`whitespace-pre-wrap wrap-anywhere`), so none scrolls and needs keyboard focus; each has a copy
  button in its corner (`code-block.tsx`, named after what it copies, a check mark and an announced "Copied." for 2 s,
  a visible line when the browser refuses), the address is one of these blocks too (one function, one look, WCAG 3.2.4); `lib/use-copy-text.ts` is shared with job
  match's "Copy debug data" (every copy control of the app uses it). `features/mcp/handler.ts` serves it with the
  SDK's `createMcpHandler` (2025-era clients served statelessly, no `subscriptions/listen`, 32 KB body, GET and DELETE
  `405`; malformed requests are not reported, a failure building the server and any other `5xx` are);
  `features/mcp/repositories.ts` answers `getBySlug` from the kept list over the route's own `cachedReads`. The route
  (ADR 0023's 2026-12-15 amendment): flag `404`, `noOtherSite` (no `Origin` passes, another site's `403`), JSON `415`,
  everyone's limit configured `503`, the instance's in-memory gate (60 a minute), then `mcp-global`
  (`MCP_GLOBAL_DAILY_LIMIT`) **before** `mcp-minute` (30) and `mcp-day` (200; raised from 10 and 80 on 2026-12-15, ADR 0023's limits amendment), so a used-up day costs no Upstash
  command; an Upstash timeout denies; `maxDuration` 30. **Counters** (ADR 0023's 2026-12-15 counters amendment):
  `features/mcp/stats.ts` over `server/buffered-stats-counter.ts` (`createBufferedStatsCounter`): the fields are added
  up in the instance's memory and written to `mcp:stats:<env>:<day>` at most every 20 s (the first after a quiet
  window at once, the rest by the write that ends it, kept alive by `waitUntil`, so the window stays under
  `maxDuration`) and 120 times a UTC day; a lower bound, never retried. Fields: `requests`, `response:4xx|5xx`,
  `client:<category>` (a fixed list matched on the name from `initialize`, read through the SDK's deprecated
  `getClientVersion`, the one place a 2025-era client's name is kept; never the name itself), `tool:<name>`,
  `result:<outcome>`, `resource:summary` and `prompt:assess_fit` (`unavailable:resource:summary` for a failed read),
  `refused:origin`, `limited:<gate|global|minute|day|timeout>` (the route's `counted` guards). Guarded like the other routes: flag `MCP_ENABLED`, the `Origin` check the MCP spec
  requires, rate limits per IP and for everyone (numbers in the environment), counters with numbers and fixed-list
  values only (never a search's text), errors to the same Sentry project. Committed with the `web` scope.
- **AI feature patterns** ([ADR 0019](docs/adr/0019-application-patterns-for-the-ai-features.md)): every feature
  that calls a model takes it through a port of its own (job match's `JobMatchModel`, the chat's `ChatModel`), never
  the Anthropic client; one adapter builds the request from the shared settings and reads the response, and the
  evaluations use the same builders and readers. The handler is a pipeline of `{ ok, value } | { ok: false, failure }`
  steps that stops at the first failure, named for the counters, never thrown or repaired. A panel that waits for a
  request is driven by a pure, tested reducer over one discriminated union of states. **Same pattern, same shape**
  (owner decision, 2026-12-07): every such step returns `Result<T, F>` from `@mirelnan/domain` (`ok(value)`,
  `fail(name)`), the failure a name from a closed union, never a sentence (the visitor's line and the HTTP status come
  from the feature's `messages.ts`); counted as `failed:<step>:<reason>`. Every AI feature has the same files:
  `features/<feature>/request.ts` (body and schema), `model.ts` (port and adapter), `handler.ts` (the pipeline),
  `messages.ts`, `client.ts` (browser fetch → `Result`), `reducer.ts` (the panel), `contract.ts` (what leaves the
  pipeline), `stats.ts` (its fields, over `server/stats-store.ts`; the chat's are still `server/chat-stats.ts` until its
  first refactor, ADR 0020), and a route that only lists its guards (`firstRefusal`) and wires the dependencies. Not a
  `Result`, on purpose: `runCvTool`'s answer (a wire format the model and the MCP server read) and configuration or
  programming errors (they throw). Job match is built this way; the chat follows in three refactors, each with no
  change of behaviour: request, signature check, route guards and messages; the model port with named failures and
  `failed:<reason>` counters; the client and the panel's reducer.
- **Feature flags** ([ADR 0013](docs/adr/0013-build-time-feature-flags.md)): a feature that is not launched is hidden
  by a build-time flag `<FEATURE>_ENABLED`, on only for exactly `"true"`. The value is inlined by `env` in
  `apps/web/next.config.ts` (`process.env.<FEATURE>_ENABLED ?? ""`), and the comparison
  `process.env.<FEATURE>_ENABLED === "true"` is written **in the module that imports the feature**, as a ternary
  (`… ? <Feature /> : null`; a `&&` kept the floating chat button in a false build, 2026-12-01), with a comment
  saying why: never a helper or an exported constant, which hide only the HTML (the import still makes a client
  reference, so the page loads the chunk). Declare each flag in `next.config.ts`, turbo.json `build.env`, the CI job's
  `env`, Vercel Preview (plain) and `.env.example` (empty). Verify with a build with the flag off: a text unique to the
  feature is in neither the HTML nor `.next/static`. `apps/web/package.json` declares `"sideEffects": ["**/*.css"]`:
  without it the bundler kept the modules a dropped client component imports (job match's messages and schemas, in a
  chunk of the 404'd route, 2026-12-08); a module of ours must therefore never rely on a side-effect-only import. A
  flagged page's `metadata` goes behind the same ternary (`flag ? { … } : {}`), or the 404 keeps its title. At launch add it for Production (the chat first passes the manual pass in
  `docs/chat-preview-test.md` on a preview); once the feature stays, remove the flag, except the flag of a feature that calls a paid model,
  which stays as its kill switch, one per feature ([ADR 0017](docs/adr/0017-ai-feature-flags-as-kill-switches.md)):
  `CHAT_ENABLED`, and `JOB_MATCH_ENABLED` (on in CI, Preview and Production since its launch; its manual pass
  is `docs/job-match-preview-test.md`). **Debug tools** ([ADR 0021](docs/adr/0021-debug-tools-off-production.md)) are
  built everywhere but production, with nothing to set: `next.config.ts` inlines `debugToolsEnv(process.env)` from
  `lib/deployment.ts` (`DEBUG_TOOLS` `"true"` unless `VERCEL_ENV` is exactly `production`, `DEBUG_BUILD` such as
  `preview@1a2b3c4` or `local`; both empty on production), and a debug component is rendered behind
  `process.env.DEBUG_TOOLS === "true" ? … : null` inline where it is imported, as a flag. Verify with a build with
  `VERCEL_ENV=production`: its text is in neither `.next/static` nor `.next/server`. Local and CI builds have it, so
  e2e and axe cover it. A debug tool uses only what the page holds and sends nothing; job match's "Copy debug data"
  (`features/job-match/debug-data.ts`, `components/debug-copy.tsx`) copies a result as JSON for review, never as an
  evaluation case. Each of the
  feature's routes checks its flag first (an API route answers `404` before the rate limits and the model, a page
  returns `flag ? <Page /> : notFound()`: an early `if (…) notFound()` before the JSX left the client code in
  `.next/static`), so turning it off (Production variable + redeploy) takes the entry points and the routes away. Other
  flags decide only what the page shows: their routes keep their own protections.
- **Error pages:** `app/error.tsx` (a page that failed in the browser; the root layout's header and footer stay) and
  `app/global-error.tsx` (the root layout failed: its own `<html>`, `globals.css`, fonts from `lib/fonts.ts`, its own
  `ThemeProvider`, React `<title>`, no header or footer, home as a plain `<a>` for a full load) both render
  `components/error-notice.tsx`: "Something went wrong", "Try again" (Next's `retry`) and "Back to the portfolio",
  focus moved to the `h1`, never the error's message, digest or stack. Pages are prerendered, so only browser errors
  reach them. Tested through a hook that is not a feature flag: `E2E_ERROR_PAGES=true` (CI only, never on Vercel,
  inlined by `next.config.ts`, declared in turbo.json and `.env.example`) renders `E2eErrorTrigger` in `app/page.tsx`
  (`boundary="page"`) and in the root layout (`"global"`), behind the same inline ternary; it throws after hydration
  while the address has `?e2e-error=<boundary>`. A build with it off has no `e2e-error` in `.next/static`.

## Conventions

- npm scope `@mirelnan/*`. Files and folders kebab-case; React components PascalCase; hooks `use-*.ts`; tests next to
  code as `*.test.ts`.
- **Imports in `apps/web`** (owner decision, 2026-12-07): `./` inside the same folder (`app`, `components`,
  `components/layout`, `components/ui`, one `features/<x>`, `lib`, `server`), `@/` for anything in another one, so
  an import shows at a glance whether it crosses a boundary; `evals/` and `e2e/` reach `src/` through `@/` too.
  `@/` is the tsconfig path, resolved by Next, `tsc`, Vitest (`vitest.config.ts`) and `tsx` (the evaluations), so
  no test needs a `vi.mock` to resolve it. shadcn's `components/ui/` keeps the imports its CLI writes.
  `sliceBoundaries` checks both forms.
- DB: plural snake_case tables, snake_case columns, FK `<entity>_id`; camelCase in TS (Drizzle `casing: 'snake_case'`).
- DB schema (`packages/db/src/schema`, one file per aggregate): surrogate key `id` (integer identity) plus a unique
  `slug`; the domain only ever sees the slug, and the mappers translate. Months are `date` columns holding the first
  day. Postgres enums take their values from the domain (`pgEnum("ownership", ownershipSchema.enum)`). Aggregate
  rules are repeated as constraints (CHECK on periods and on a case study's subject, composite FK
  `(experience_id, phase_id)` so a phase belongs to the same experience, `UNIQUE NULLS NOT DISTINCT`).
  `onDelete: "cascade"` only inside an aggregate; references between aggregates block the delete. Constraint names are
  snake_case (name composite ones explicitly). No `created_at`/`updated_at`: data comes only from the seed and its
  history is in git. `packages/db/migrations` is generated, reviewed and committed, never edited by hand.
- AI tool names: verb_noun snake_case (`get_profile`, `search_cv`). API routes: kebab-case nouns (`/api/job-match`).
- TypeScript `strict` + `noUncheckedIndexedAccess`.
- Conventional Commits, enforced by commitlint in the `commit-msg` hook: scope optional but one of `web`,
  `domain`, `cv-data`, `db`, `ai`, `tooling`, `ci`, `deps` (`commitlint.config.mjs`). A new package
  means a new scope. `docs:` for prose only, `chore(tooling):` for shared tool config, `build:` for dependencies and
  build orchestration.
- Migrations via `drizzle-kit generate` + `migrate` (never `push` against production). Seed is idempotent.
  **A new `NOT NULL` column on a table that has rows** is two generated migrations shipped together: add it with
  `.default("")` and generate, then drop the default and generate again; the seed then writes the real value. A single
  `ADD COLUMN … NOT NULL` fails on existing rows. **Order on every deploy: `db:migrate` → `db:seed` → `next build`**,
  because the build prerenders from the database and reads the new columns.
- `Profile.intro` is the opening of `summary`, word for word (a `profileSchema` refinement): the hero shows it.
- **Seed** (`packages/db/src/seed/write-cv-data.ts`): `writeCvData(db, data)` parses with `cvDataSchema` first, then one
  transaction: `TRUNCATE … RESTART IDENTITY CASCADE` on every table, inserts in dependency order, slug → id maps that
  throw on an unknown slug (in Drizzle an `undefined` value means DEFAULT, so a silent miss would insert a wrong row).
  It takes the driver-independent `Database` type, so tests run it on PGlite (in-memory Postgres, the real migrations)
  and the CLI on Neon. `cv-data` is the source of truth: the database is rebuilt from it, never edited.
- **Drizzle repositories** (`packages/db/src/repositories/drizzle-<entity>-repository.ts`): one factory per port,
  `createDrizzle<Entity>Repository(db)`, returning a plain object. Each query selects the domain's columns explicitly
  (no `getTableColumns`, so a new column never leaks into the domain) and turns a foreign key into its slug with
  `innerJoin`. Order from `position`, or `id` where a table has none. No zod on read: the trust boundary is the write.
  Aggregates load in a fixed number of queries (no N+1): roots first, then one query per list filtered with
  `inArray(<parent>_id, ids)` in `Promise.all`, mapped by the pure functions in `to-domain.ts`; a nullable reference
  uses `leftJoin`; `list()` and `getBySlug()` share one loader. Tests are round trips on PGlite via
  `createTestDatabase()`: seed `cvData`, then `toStrictEqual` against it (fictitious records cover aggregates `cv-data`
  does not have yet).
- **Postgres access** ([ADR 0003](docs/adr/0003-orm-drizzle.md), amended: node-postgres, not the Neon serverless
  driver): `pg` + `drizzle-orm/node-postgres` over TCP for scripts and the app (Neon's recommendation for Node.js and
  Vercel Fluid compute; the HTTP driver has no interactive transactions, which the seed needs). `src/client.ts` →
  `connectToPostgres(url)` returns `{ db, pool, close }`. Command-line scripts live in `src/cli/` (`no-console` off
  there only), run with `tsx --env-file-if-exists=.env.local` (in CI the variables come from the environment).
  Migrations run through `drizzle-orm`'s `migrate()` (same API as the PGlite tests), so `drizzle.config.ts` never holds
  credentials and drizzle-kit stays offline (`generate`, `check`).
- **Read-only role:** `pnpm --filter @mirelnan/db db:reader` creates `portfolio_reader` with SQL (roles made in the Neon
  console join `neon_superuser`) or rotates its password; `CONNECT`, `USAGE` on `public`, `SELECT` on every table and
  default privileges for future tables; nothing on the `drizzle` schema. The password is 256 random bits in base64url,
  checked against `^[\w-]{32,}$` before it goes into the SQL text (`CREATE ROLE` takes no bind parameters). The script
  verifies by logging in as the reader and writes `DATABASE_URL` to `packages/db/.env.reader.local` (mode 600,
  git-ignored), never to the terminal. Grants are tested on PGlite.
- **`@mirelnan/db` public API:** `exports: { ".": "./src/index.ts" }` + `sideEffects: false`; `index.ts` exports only
  `connectToPostgres(url)` (+ `PostgresConnection`), `createDrizzleRepositories(db): Repositories` and the `Database`
  type. Tables, ids and `writeCvData` stay internal.
- UI: light + dark + system themes via `next-themes`; colours only through CSS tokens (no hardcoded colours); a
  visual pattern used in more than one place is an `@utility` in `globals.css`, never an arbitrary
  `bg-[…]` value repeated in components; no
  invented metrics, no skill progress bars. English only (`<html lang="en">`).

## Accessibility (first-class requirement)

Target **WCAG 2.2 AA**, in both themes ([ADR 0004](docs/adr/0004-accessibility-wcag-2-2-aa.md)). Every code review
checks accessibility.

- **Enforced by tooling:** `eslint-plugin-jsx-a11y` (strict); `theme-contrast.test.ts` (every text pair 4.5:1, the
  focus ring and input border 3:1, both themes: a token change that breaks AA fails the tests); `@axe-core/playwright`
  in CI; Lighthouse Accessibility = 100 (Lighthouse CI is not set up). E2E tests query by role/accessible name
  (`getByRole`).
- **E2E setup:** `apps/web/playwright.config.ts` runs `apps/web/e2e/` against the production build (`next start` on
  port 3100) as two projects, Desktop Chrome and Pixel 7. `accessibility.spec.ts` runs axe with the WCAG
  2.0/2.1/2.2 A and AA tags on `/`, `/?skill=php` (hidden content opened), `/accessibility` and a 404, in light and
  dark, and lists any violation by rule and element. `page.spec.ts` covers the h1, the section navigation (the sheet on
  phones), `?skill=`, the security headers, the SEO tags and JSON-LD, `robots.txt`/`sitemap.xml`/`llms.txt`, the 404, the alternating full-width sections (light and dark), no
  sideways scroll at 320px and 1440px (longest skill selected, every disclosure open), WCAG's text spacing with no text cut (1.4.12) and the focus never under the sticky header, Tab then Shift+Tab with reduced motion (2.4.11; `e2e/a11y-checks.ts`, also run on a job match result), the current section in the
  header and a focused section's whole outline on screen, every card's surface and padding, every disclosure's labels,
  nesting and target, and every new-tab link's `rel` and name. CI installs Chromium (`playwright install --with-deps chromium`) and runs the web `test:e2e` script after the
  build; Vitest excludes `e2e/**`. Versions pinned exact (`@playwright/test`,
  `@axe-core/playwright`). The public statement is `app/accessibility/page.tsx` (footer link, sitemap); it claims only
  the checks that run (no screen-reader testing is claimed).
- **Every new page or feature ships with its e2e accessibility coverage**, in the same pull request: a new route goes
  into the `pages` list of `e2e/accessibility.spec.ts` (axe in light and dark, desktop and phone); a new interactive
  state that reveals or changes content (a dialog or sheet open, a panel expanded, a selection, an error message, a
  streamed chat answer) gets an axe run in that state, plus a `page.spec.ts` test that drives it with `getByRole`
  (keyboard included when it matters). The accessibility statement is updated if the checks change.
- Semantic HTML first, ARIA only where HTML is not enough; one `h1`, no skipped heading levels.
- Full keyboard support, visible focus, skip link, focus never hidden by the sticky header. `globals.css` gives every
  element one focus style (`:focus-visible` → 2px solid `outline-ring`, offset 2px); the root layout renders `SkipLink`
  (first Tab stop, `href="#main"`), the sticky `SiteHeader` and `<main id="main">`; the header height is the
  `--header-height` token, reused as `scroll-padding-top` on `<html>`. Smooth scrolling only under
  `prefers-reduced-motion: no-preference`, and only inside a page: `<html data-scroll-behavior="smooth">` lets Next
  turn it off for a change of page (Next 16 no longer does it by default), so a new page starts at its top at once; the translucent header turns solid under `prefers-contrast: more`.
- Contrast ≥ 4.5:1 for text (≥ 3:1 for large text and UI parts); targets ≥ 24×24px; reflow at 320px / 400% zoom.
  Colour tokens live only in `apps/web/src/app/globals.css` (OKLCH, `:root` + `.dark`). shadcn's defaults failed four
  pairs (muted text on muted, light ring, both inputs), so those tokens are corrected there. Two tokens of our own
  (page redesign, 2026-12-04): `prose` (light oklch 0.40, dark 0.83) is the colour of text meant to be read
  (the hero's intro, card bodies, phase summaries, case studies, How I work, education and languages, the
  accessibility statement's lead), while `muted-foreground` stays for labels, periods and meta lines; `band` (light
  0.97, dark 0.205, not `muted`'s 0.269) is the full-width background of every other section, and anything drawn
  on it as a card uses `background` (in dark `card` equals the band). Every text, ring and input pair on `band` is in
  `theme-contrast.test.ts`; muted text on the light band is the tightest pair (4.84:1).
- Respect `prefers-reduced-motion`, `prefers-contrast`, `forced-colors`. Never convey state by colour alone.
- External links (the owner's profiles such as LinkedIn, and the product links in the timeline) open in a new tab with
  `target="_blank" rel="noopener noreferrer"`, a visible ↗ (`aria-hidden`) and an `sr-only` "(opens in a new tab)"
  (WCAG G201), always through `components/external-link.tsx` (`ExternalLink`, three variants and no `className`: `plain` takes its line's look, `emphasis` is 14px medium sans in
  the text colour, for a link in a muted or mono line, `card` a `LinkCard`'s title stretched over the card); an e2e test checks every `<a target="_blank">` on `/` and `/accessibility`,
  so a hand-written one fails. In-page and same-site links open in the same tab.
- **One accent: teal** (light ≈ teal-700 `#0f766e`, dark ≈ teal-300 `#5eead4`). It marks information only
  (availability badge, the "Owned" pill, phase numbers, the selected skill together with a check mark), never
  decoration: icons (How I work) take the text colour. Its
  own tokens (`brand`, `brand-soft`) in `globals.css`, separate from shadcn's `--accent` (the neutral hover
  background), with their pairs in `theme-contrast.test.ts`.
- **Highlights:** featured highlights of the roles and the personal projects as cards
  (`features/portfolio/highlights.ts` → `highlightCards`, a tested pure function; `components/highlights.tsx`), ordered
  by `featured.rank` (1–4, set in the data, independent of the bullets' CV order, which the timeline keeps); a role's
  card reads "<company>, <years>" (the phase's years when it has a phase) and links to `#experience-<slug>`; a
  project's reads "<name> · Personal project · <years>", links to the project's case study when it has one, and never
  carries the "Owned" pill (owner decision, 2026-12-09: the pill contrasts owned with contributed client work); an
  "Owned" pill only for owned highlights (`components/owned-badge.tsx`: `brand` on `brand-soft`, a check mark that is decoration, the
  word carries the meaning; the timeline's owned bullets and job match's evidence use the same pill; contributed ones carry no label). Section titles use `components/section-heading.tsx`. Grids
  use container queries (`@container`, `@2xl:grid-cols-2`).
- **Experience timeline:** each experience shows its first 3 highlights in CV order (5 until 2026-12-13, owner decision), the rest behind a native
  `<details>`/`<summary>` ("Show all N" / "Show fewer": no JavaScript); the JWX phases are `band` cards, newest first and
  numbered in the order they happened (period, industry, summary, product); a product is one line, "Product ·
  <industry> · <name> ↗", without its description, naming the product's own industry (it can differ from the phase's).
  Badges show only the skills from the CV's "Technologies" line and the brief (`cardSkills`). Roles that ended more than
  10 years before the build month sit under an "Earlier experience" disclosure (`splitByAge`; the month comes from a
  `"use cache"` query, since the domain reads no clock). Each role is `#experience-<slug>`. Under a role's title, only
  the company: employment type, work mode and location stay in the data (chat and job match answer from them) but are
  not shown. Helpers are pure and tested (`features/portfolio/format.ts`, `timeline.ts`).
- **Skills:** grouped by the CV's categories (`skillGroups`), groups in the order of their most important skill, skills
  by `position`; each skill shows its tenure from `skillTenure` in `domain/rules` (the union of the periods of its role, phase and
  project links; [ADR 0009](docs/adr/0009-personal-projects-in-skill-years.md)),
  rounded **down** to whole years by `tenureLabel` ("10+ yrs", spoken "over 10 years" through `sr-only`), so a claim
  never overstates. The chat gets the same rule as a phrase from `list_skills` (`tenure`: "less than a year", "N
  years", "more than N years"; no numeric field), repeated word for word. Likewise `list_experiences` and `get_experience` give
  each role `status` (`"ended"` / `"ongoing"`, from `period.end`), and the prompt tells an ended role in the past
  tense with its end month, never "has worked … since", and answers "where does he work" with the most recent role, then his availability from `get_profile`, and nothing else about where he is now. Only the **top 12** (`topSkills`) are always visible; all of them, by category, sit behind "Show all
  N skills by category", which a `?skill=` link to a skill outside the top opens.
- **Skill filter:** each skill is a `<button aria-pressed>`; `?skill=<slug>` is the state, so a selection is a shareable
  link (the chat and job match link to skills). The page stays static: the server `components/skills.tsx` wraps the
  client `SkillFilter` (`useSearchParams`) in `<Suspense>` whose fallback is the same `SkillList` with nothing selected,
  so every skill is in the prerendered HTML; a press calls `window.history.replaceState` (no request, Back does not step
  through skills). The "Where it was used" panel (`SkillUsage`: tenure, roles linked to `#experience-<slug>`, the
  sources' context notes, and the personal projects as plain text, "<name> · personal project · <years>", since the
  page has no projects section to link to) is a sticky `aside` with `aria-live="polite"` on large screens and sits under the selected
  skill's group on small ones. Roles carry `data-experience`; each shows a client `SkillMatch` ("✓ <skill>", read as
  "Uses <skill>", teal border, `brand-soft`, 12px) in its own `<Suspense fallback={null}>`: the only highlight (years
  and rule keep their colours, non-matching roles are not dimmed). An effect scoped to `#experience` opens a closed
  "Earlier experience" when a role inside matches. On the first render only, a `?skill=` link scrolls to its fragment
  (`?skill=ngxs#experience-sware`, the shape the chat's source chips use), otherwise to the pressed skill through a
  `pressedRef`; that effect is declared after the timeline one, because opening "Earlier experience" moves everything
  below it. `toggledSkillSearch` and `selectedSkill` are pure and tested.
- **Case studies:** `caseStudyCards` (pure, tested) resolves each story's subject to its role and phase ("JWP Connatix ·
  Content management suite · 2023–2024", the company linked to `#experience-<slug>`); a story about a personal project
  has the subject "<name> · Personal project · <years>", as text without a link (the page has no projects section). Each card (`#case-study-<slug>`) shows the title and the context; the
  approach, outcome and what it shows are a `<dl>` in a native `<details>`. No category labels (not in the data).
- **How I work:** the CV summary's sentence about spec-driven development, word for word (`workflowIntro`, tested;
  `sentences` in `format.ts`, shared with the metadata), then the `workflow` steps as an `<ol>` of `Card`s, each
  titled "1 · Specify" in 16px semibold mono teal, number and title alike (the number `aria-hidden`), three columns from `@2xl`. Each title sits on one row
  with its Lucide icon (`stepIcons` by slug: `FilePenLine`, `SquareTerminal`, `GitPullRequest`; a slug without an
  entry shows none) in a 40px `border-input` square, `aria-hidden`, in the text colour: decoration, never teal.
- **Education, languages and footer:** `components/education-languages.tsx` renders two short sections side by side from
  `md` (`#education`, `#languages`; the CEFR level only when there is one). `components/layout/site-footer.tsx` is
  rendered by the root layout, so the 404 has it too: the name, the email address as text (a `mailto:` link), LinkedIn
  (new tab) and the accessibility statement link, from the profile. No "Let's talk." or "Built with Next.js" lines (no
  source).
- **Section navigation:** one indicator of the current section, in the header, no progress line. The client
  `SectionNav` renders the links inline from `md` and in a shadcn `Sheet` (focus trap, Esc, focus back to the trigger)
  below it; links are `/#<id>`: plain anchors on the home page, Next `Link`s elsewhere (a plain anchor from job match
  reloaded the site and lost its result and the chat's conversation). A section is marked current only on the home page (`usePathname`):
  elsewhere the footer alone marked the last one, and after a navigation the hidden home page keeps its sections in the
  document. A page of its own comes after the sections (`pages`, from
  the root layout behind its flag: job match's "Job match"; inline it sits after a thin rule, `aria-hidden`), a Next `Link` with `aria-current="page"` while it is open
  and the same underline; in the sheet it is last, after a rule, and the sheet's title becomes "Menu". With a page link
  the inline row starts at `lg` (at 768px it scrolled sideways, measured 2026-12-08; an e2e test checks 768, 1023 and
  1024). The current section gets `aria-current="location"`, the text
  colour and a 2px teal underline (every link carries a transparent one, so the change is a 300ms colour transition,
  `motion-reduce:transition-none`). It comes from an `IntersectionObserver` over a band from the bottom of the header
  (the `--header-height` token, in px) to 45% down the screen, the first section in the band being current, not from
  scroll listeners reading layout; a second observer marks the last section once half of the footer (`#contact`) is in
  view; a pressed link wins until the reader scrolls (wheel, touch, key).
- **Typography:** Geist Sans for text, Geist Mono for periods, durations, labels and section titles. `h1` fluid from
  40px (phone) to 56px (desktop) with `clamp()`, headline 20 → 24px; body 16px, line-height 1.6. Reading width ~760px,
  content container 1040px. **Four-step scale** below the hero titles: 12px (`text-xs`, mono labels, badges, periods),
  14px (`text-sm`, secondary lines), 16px (`text-base`, everything meant to be read, and card titles in semibold: highlights,
  roles, case studies, the skill panel; How I work steps in teal mono; page redesign, 2026-12-04) and 20px (`text-xl`, section titles only: mono,
  uppercase, tracked, semibold, in the text colour; no rules or borders added). Hierarchy comes from weight and
  colour, not 1px steps; a skill's time never wraps (`whitespace-nowrap`), its name does; no arbitrary `text-[…]` sizes. `<summary>` toggles (`Disclosure`) get
  `py-0.5` (24px target) and 44px under `pointer-coarse`, through padding: a `display: flex` summary loses its
  disclosure marker.
- **No copy without a source:** every visible sentence about the owner comes from the data. "How I work" is the three
  steps Specify → Implement → Own the result stored as data (`WorkflowStep { slug, title, body, sourceSlug }`, table
  `workflow_steps`, port `WorkflowRepository`), worded in the first person from the employment brief's answer on AI
  tools, so the chat can answer "How do you work with AI tools?" from the same records.
- **AI in the UI:** the chat opens from "Ask about me" in three places, all with the same name and chat icon (WCAG
  3.2.4), as in variant F of the design canvas: the header's button with the ⌘K hint (from `sm`), the hero's (outline,
  second after Download CV; side by side with it on phones) and, on phones only, a floating round button at the
  bottom right (`ChatFab`: 56px, over the safe area, solid background; the panel's overlay covers it while open, and a spacer under the footer keeps it off the
  footer's links), and below `sm`, where the header has no room for its button, as the last item of the menu sheet,
  plain text like the links after the rule (`ChatMenuItem`, passed by the root layout through `SiteHeader`'s
  `menuActions` slot; it opens the panel through `useAfterMenuCloses` once the sheet has closed and focus is back on the
  menu's trigger, so closing the panel returns it there); ⌘K / Ctrl+K anywhere toggles it. The panel is a 460px side sheet on desktop and full screen on
  phones. Under the hero's two buttons, the ways to get in touch are a line of links ("Get in touch: Email ·
  LinkedIn ↗"). Teal stays for information: no button is teal. One panel, in the header; whether it is open lives in `ChatOpenProvider` (`features/chat/chat-open.tsx`, a
  context, like an Angular service holding a `BehaviorSubject`), which the root layout puts around the header and
  `main` and the footer behind the same inline `CHAT_ENABLED` comparison. The hero gets the chat's `ChatButton` through an `action`
  slot from `app/page.tsx` (features do not import each other), so a false build leaves both out. The shortcut is
  `isChatShortcut` (pure, tested: ⌘ or Ctrl with K, not with Shift or Alt, not held, not while an input method
  composes; with a modifier it is not a single-key shortcut, WCAG 2.1.4) and calls `preventDefault`, since the
  browser uses Ctrl+K for its search field. The header's button carries `aria-keyshortcuts="Meta+K Control+K"` and,
  from `sm`, a visible `<kbd>` hint ("⌘K" or "Ctrl K", from the platform) that the server leaves out and the browser
  fills in after hydration (`useSyncExternalStore`, server snapshot `null`), `aria-hidden` so the name stays "Ask
  about me". The dialog's default return focus sends focus back to whatever was focused before it opened (the hero's
  button, or the element where ⌘K was pressed). An effect clears a followed chip's target as soon as the panel opens,
  however it opened: cleared only when the opening animation ended, an Escape pressed earlier sent focus to the old
  target. It speaks in the third person, by name ("Mirel
  worked…"), never as the owner, and an answer written from the CV ends with source chips that link to the role, skill, case
  study or working method it names (ADR 0016; a chip per phase is a later change). Job match is its own route, `/job-match` (linked from the header's navigation as "Job match" and from a card beside the hero, under it on phones, a `LinkCard` (`components/link-card.tsx`, shared with For developers: `Card as="aside"`, an icon, the title the one link, stretched over the card, a line, → or, for another site, `ExternalLink`'s ↗; `headingLevel` 2 or 3) titled "Match me to your role"; `features/job-match/components/job-match-card.tsx`, passed to `Hero` through its `aside` slot by `app/page.tsx`, behind the flag; without it the hero is unchanged; under the hero, below `lg`, it keeps the intro's width, `max-w-2xl`),
  so the home page stays static; requirement → importance → linked evidence → match ([ADR 0018](docs/adr/0018-job-match-as-a-two-step-chain.md)).
  The form, the coverage bar and the table take the container's full
  width; the intro and the summary stay at the reading width (760px). Under each requirement its label from the description, "Required" or "Nice to have" (12px mono, never edited). The
  **Match** column shows the word and dots (●●● Strong, ●●○ Partial, ○○○ Missing), never colour alone; every match is a pill with an outline and no fill:
  Strong a solid `brand` outline and semibold `brand` text, Partial a solid `border-input` outline, Missing a dashed
  one in the muted colour; the dots are SVG circles in `currentColor` (`aria-hidden`), never the ● ○ characters, and
  never a ✓ (it means "Owned" here). Each row's **Importance** is a native
  `<select>` ("Importance for <requirement>": High, Medium, Low, Not counted), starting at High for required and
  Low for nice to have (one fixed rule, never chosen per result); the computation reads only the importance, never the label (a wrong label is corrected by
  the importance). The **weighted coverage** is computed in the browser by a pure, tested function (High 4 · Medium 2
  · Low 1 · Not counted 0, each level twice the one below; Strong 1 · Partial ½ · Missing 0; `Σ(w·v)/Σw`), shown as
  a bar filled as far as the points earned (one fill, no legend: which requirement is Strong or Partial is the table's
  job; outlined, `aria-hidden`; filled in `CanvasText` in forced colours, since the browser drops the backgrounds)
  and a sentence naming its band, rounded down ("Most of what matters to you is in the CV", the band's word bold and
  uppercase in `brand`, the same for every band, never a colour per band; five bands: Everything, Most from three quarters, More than half strictly over half, Some from a quarter, Not much; owner decision, 2026-12-10; the ADR has the
  bands), announced through `aria-live="polite"`. **Never a percentage in figures** (it anchors and can be quoted out of
  context). How it is calculated (the weights and bands, and a table of each requirement's points at stake and
  earned) sits in a closed `Disclosure`, "How it is calculated". The **summary** sits right under the bar, before the table, on every screen (owner decision, 2026-12-10; with no
  checkable requirement it is the result's own `h2` section, "Summary"): a `<dl>` written by a pure, tested function
  (`summaryOf`) in the browser from the requirements' text, matches, importance and the requirements left for the
  interview (the match call writes no text at all), one line per match in the table's own words, "Strong · 15",
  "Partial · 6", "Missing · 7", then "For the interview · 2 (worth asking about)", each with at most 3 names
  (the most important first, then the description's order; a name over 40 characters cut at a word with "…"), then
  "and N more"; a line with nothing is left out, a Not counted requirement is in the table only, and no sentence
  introduces the lines (ADR 0018's 2026-12-10 summary amendment). It follows the importance and is not a live region. A changed importance never
  calls the model, is never sent and never moves a row. The table is grouped by match (a `<tbody>` each with a
  `<th scope="rowgroup">` and its count), required before nice to have, then the description's order, fixed when the
  result arrives (WCAG 3.2.2). **On phones** (owner decision, 2026-12-10): the intro keeps only its first sentence, the cards have no explanation line (the group headings say it), each card shows two pieces of evidence and the rest behind "Show all N pieces of evidence" (three are all shown), each card's match pill sits beside its requirement (next to the importance it wrapped at 390px), and the importance's label sits above its control. The table shows three pieces of evidence per row, the rest behind the same toggle (four are all shown). The caution ("AI answers can be wrong…") closes the result, after the table or the cards. Requirements a CV cannot show (`checkable: false`) are not rows: the summary leaves
  them for the interview. A match is judged against what the requirement asks, never a fixed scale; a personal project is evidence like a
  role (Strong included, leading its own work included), Partial only where the requirement says "professional" or
  "commercial" (ADR 0018's 2026-12-11 amendment); leading people (a team, mentoring) is Missing unless the evidence
  shows people led, owned work included (ADR 0018's 2026-12-11 leading amendment); for a
  requirement with `minMonths`, the server caps it at Partial unless a cited skill's `skillTenure` reaches it (only the skill the requirement
  names, through `technologiesIn`, when it names one and nothing related or missing: "2+ years of LLMs" is checked on
  LLM, never on another AI skill the model cited, which the code cites first; ADR 0018's 2026-12-12 named-skill
  amendment; or,
  when no skill is cited and the requirement is not a technology, the `career` record's: a technology's years never come from the career); a duration over several skills is split into one requirement per
  skill ("3 years of MongoDB, TypeScript and React" is three rows); an "or" list ("React, Angular or Vue.js") is met by any one of
  them, and so is a list of examples ("such as", "e.g.", "precum", "A / B or similar": one row; a cap on overall
  experience and an "or" whose alternative a CV cannot show, "or willingness to learn it", are for the interview;
  ADR 0018's 2026-12-09 amendment, "and" lists of examples included since 2026-12-11); a duty every role has (one
  that names no technology, practice or domain, or only a technology already asked: "write clean code", "build the
  checkout in React") is for the interview, a stack the description lists or describes is always nice to have, and
  where and in which language the team works are read from the presentation too (ADR 0018's 2026-12-11 amendment);
  a technology the CV does not name is Missing to the model however close to one it names (Vue with React shown),
  then the code applies the owner's related skills (`technologiesIn` in `domain/rules/related-skills.ts`, shared with
  the chat): a Missing technology or practice whose job a CV skill does becomes Partial citing that skill ("React.js ·
  4 years · similar to Vue.js", `similarTo` on the row), another name for a skill Strong (React Query), only when
  every technology the requirement names is in the lists, never for leading or a domain (ADR 0018's 2026-12-12
  amendment), and a
  version, syntax or part of one it names is that technology, the version never checked (React 18, HTML5, CSS3,
  SCSS, Apollo Client); a degree is evidence only for an education requirement and a language level only for a
  language one: the code drops either cited for another kind first, and a Strong or Partial left with nothing becomes
  Missing ("Experience in fintech" citing the finance degree; ADR 0018's 2026-12-13 amendment); a language
  requirement that names one language is judged by code, never the model (`languageAsked` in
  `domain/rules/language-levels.ts`: A1 < … < C2 < native, "fluent" C1, "near-native" C2, English and Romanian
  words): asked at the CV's level or below Strong, above it Partial, a language the CV lacks Missing, no level any
  level; several languages, or a level the CV does not give, stay the model's (ADR 0018's 2026-12-13 language
  amendment); a degree likewise (`degreeAsked` in `domain/rules/degree-levels.ts`: bachelor < master < doctorate,
  a generic "degree" a bachelor's; fields by family, finance with banking and economics, accounting and business
  apart): a CV degree in a field asked at the level asked or above Strong, lower Partial, another field Missing
  ("Computer Science or a related field" included), no field any; a certification, "or equivalent experience" or a
  field the lists do not know stay the model's (ADR 0018's 2026-12-13 degree amendment). Under the field, always visible and tied by `aria-describedby`, one guide sentence, the page's one instruction (the intro only says what it does): "Paste one job description:
  its requirements and responsibilities." (no prefilled example, no placeholder alone; ADR 0018's 2026-12-10
  amendment). Text that is not a job
  description gets one fixed reply, with no match call: "This doesn't look like a job description. Paste one job
  description: its requirements and responsibilities." Only "Analyse the
  match" calls the model: it is `aria-disabled` with its reason while the field is
  empty, under 200 characters, over 10 000 or unchanged since the last analysis (an empty field has no line: the button is described by the guide; each other reason one line, its
  `aria-describedby`, from `blockerLines` in `messages.ts`; the button stays focusable); a character count, like the
  limits, on `cleanDescription`'s text; while it runs, the page moves to where the result will be
  (`components/analysis-progress.tsx`, mounted per request: focus on its "Requirements and evidence" heading without the
  browser's scroll, then `scrollIntoView({ block: "start" })` to the top under the header, since `focus()` alone left
  it at the bottom of a short screen; described by the status line), with one `role="status"` line that follows the route's real
  stages (`stageLines`: "Analysing the description…" until the first, then "Step 1 of 2: reading the requirements…",
  "Step 2 of 2: matching with the CV…"; short enough for one line on a phone), no elapsed seconds (owner decision, 2026-12-10: at 20 s and more a counter puts the wait first), a spinner before it (`LoaderCircleIcon`, `aria-hidden`, text colour, `motion-safe:animate-spin`), "Cancel" (focus back to
  the button) and an `aria-hidden` skeleton (`motion-safe:animate-pulse`); a request that ends without a new result
  gives focus back to "Analyse the match" when it was in that area; the earlier result is hidden while a new analysis runs (it would be read as the new one's) and comes
  back, importances included, after a failure, a cancel or a not-a-job-description reply, with "This result is for the
  previous description, which starts: “…”" under its first heading (`earlierResultLine`, about 60 characters cut at a
  word; not shown while the field holds the text it answered) and without taking focus; only a new result replaces it
  (ADR 0018's 2026-12-08 amendment); a failure or a not-a-job-description reply is a `role="alert"` under the buttons
  (the rejected text is remembered apart, so it is not sent again); a reply that removes Cancel while it has focus
  gives focus to "Analyse the match", and a new result takes focus only from the buttons or the page, never from the
  field; leaving the page does not cancel a request
  (the page is kept hidden, so Back finds the reply); the panel's state is `features/job-match/reducer.ts`
  (one union, a request id so a late reply is ignored; ADR 0018's 2026-12-07 page amendment); the last result kept in
  memory, never `localStorage`. Each piece of evidence is the data's own words: a highlight as its sentence with
  "Owned" when owned and its place as the link, any other record by its name as the link and what it adds ("TypeScript ·
  4 years, 5 years asked", the years asked added by code from `years` after a skill's or the career's, only on a row
  short of Strong: on a Strong row they read as a gap, owner decision 2026-12-11); no link for a
  personal project; "Not in the CV." for a requirement with none. The links are Next `Link`s in the same tab: with
  Cache Components the page is kept hidden in an `Activity`, so Back finds the result and the importances as they
  were; its effects run again when it is shown, so focus moves to the results only once per result (a ref). No score chosen by the model, no interview questions,
  no chart of the counts, no separate gaps list, no summary from the model. Its flag is its kill switch: off, nothing on
  the site mentions it (the accessibility statement's line about it is behind the flag too). The chat is hidden by the feature flag `CHAT_ENABLED` (see
  "Feature flags" under Architecture): CI, Vercel Preview and Production set it (launched 2026-12-01; turning it off is the kill switch). The root layout
  passes `<ChatPanel />` to `SiteHeader` through its `actions` slot (layout components never import from
  `features/`), behind `process.env.CHAT_ENABLED === "true"` written in the layout itself; the check is that a build
  with `CHAT_ENABLED=false` leaves no "Your question" in `.next/static`. The panel (`features/chat/components/chat-panel.tsx`)
  keeps its state outside the sheet's content (closing keeps the conversation), labels the field "Your question" for assistive technology only (`sr-only`; the visible hint is a placeholder in `muted-foreground`), empties the field as soon as a
  question is sent (the question shows in the conversation while it waits) and puts it back on a failure unless the
  visitor has typed something new, sends the signed answers back as
  they came (`features/chat/client.ts`: a loose schema, so a new signed field survives the round trip), renders
  answers as React text, and uses `role="log"` for the conversation, an always-present `role="status"` for
  "Thinking…" and `role="alert"` for errors; the error lines both sides know are in `features/chat/messages.ts`.
  While it waits, `components/elapsed-time.tsx` shows the seconds next to "Thinking…" ("1.2s", `formatElapsed`,
  rounded down, every 100 ms from `performance.now()`), mounted per question so it starts at zero, `aria-hidden` and
  **outside** the status region (inside it, every tick would be read aloud). Layout follows the design canvas: header
  and form separated by borders, the visitor's questions as right-aligned bubbles, Send as a 44px arrow icon button
  named by `aria-label`, a one-line caution under the field next to "New conversation". The seconds sit at the right end of the "Thinking…" row. Below `sm` (the full-screen phone
  sheet) the header keeps only the title (`SheetDescription` is `hidden sm:block`, still the dialog's accessible
  description; an `aria-hidden` copy opens the conversation), the "Try asking" label is `sr-only` (the group keeps its
  name) and the field is one line (`h-11`, as tall as Send; `sm:h-auto` gives two rows on wider screens), so the
  placeholder stays short enough for one line at 320px ("Ask about Mirel's work"). "Try asking" (a
  `role="group"` named by its visible mono label) lists `features/chat/suggestions.ts`; each suggestion is an
  evaluation case word for word (`suggestions.test.ts`), so a suggestion needs its case first; a suggestion leaves
  the typed text alone, and the group is shown only while the conversation is empty (gone as soon as a question is
  sent, typed or suggested; back after "New conversation" or a reload). The
  caution under the field reads "AI answers can be wrong: check the linked sources or the
  timeline." A 320px e2e test checks that nothing scrolls
  sideways (Pixel 7 is wider than that). "New conversation" empties the conversation **and** the field (a follow-up
  typed for the old one does not fit the new one). When the conversation cannot take another question (the server's
  "can no longer continue", `restart` in `ChatReply`, or a full conversation), that button gives way to "Start a new
  conversation" right under the line, which keeps the question in the field, ready to send. **Scrolling:** the log
  scrolls the last question to its top (as far as the content allows) when a question is sent and when its answer
  arrives (smooth only under `prefers-reduced-motion: no-preference`), and instantly when the panel opens again (its
  content mounts again at the top); an answer that arrives after the visitor scrolled the log (wheel, touch, keys,
  listened to on the log rather than as JSX handlers, since the log is not a control) leaves the scroll alone.
  Found on the preview pass (`docs/chat-preview-test.md`).
  Its e2e tests (`e2e/chat.spec.ts`) fake `/api/chat` with `page.route`: CI needs no API key. **Source chips** ([ADR 0016](docs/adr/0016-source-chips-from-named-records.md); the API's citations were
  measured and rejected, [ADR 0015](docs/adr/0015-source-chips-from-native-citations.md)): `answerSources` in
  `@mirelnan/ai` (pure) picks the records the turn's successful tool calls returned (`TurnResult.outputs`) and the
  answer names (a role by its company's short name in any case, a skill by its name, one word with its case; a role's
  skills count as returned when `get_experience` read it), then a case study
  or the workflow read in full; each once, at most four. The handler loads the names through the injected
  `sourceCatalog` only for an answer written with tools (a failure, or a read over 2 s, since the database has no query timeout, means no chips, reported, never a failed
  answer),
  and `sourceLinks` (`lib/source-links.ts`, shared with the MCP server's links) builds each label and link from the page's anchors. The links go
  **next to** the signed turn, not inside it: they never go back to the model, so nothing needs to trust them later,
  and the signed fields stay as they are. The browser keeps them per answer, never sends them back, and accepts only a
  label and a link to a place on the home page (`/#…` or `/?skill=…#…`), each link once. The panel renders them (`components/source-chips.tsx`) as a
  `<ul aria-label="Sources">` under the answer, one rounded mono chip per link (`pointer-coarse:min-h-11`), keyed by
  its `href`, nothing for an answer without sources. Each chip ends with → (`ArrowRightIcon`, `aria-hidden`, so the
  label stays the link's name) and is underlined on hover and focus: on the preview pass the bare chips read as tags.
  Never ↗, which on this site means "opens in a new tab"; no icon per kind of source. Each chip is a Next `Link`, never a plain `<a>`: an anchor to
  `/?skill=…` reloads the page and loses the conversation. Following a chip in the same tab closes the panel (on a
  phone it covers the page; the conversation stays), and once the closing animation ends (`onOpenChangeComplete`)
  focus moves to the target: closed `<details>` around it opened (Chromium opens them for a fragment, other browsers
  do not), `tabindex="-1"` added if it is not focusable, so the next Tab continues from there. The dialog's own
  `finalFocus` cannot do it (given a non-tabbable element it focuses the first link inside), so it returns `false`
  while a followed target is pending; the pending target is cleared only when the panel opens again, because
  `finalFocus` is asked once more when the popup unmounts. A click that opens elsewhere (Ctrl/Cmd, Shift, Alt, middle
  button) leaves the panel open. Escape and the close button still give focus back to the trigger (WCAG 2.4.3).
- Use Base UI primitives (via shadcn/ui, base `base`, style `base-nova`) for dialogs, menus, tabs; don't hand-roll
  them. shadcn copies component source into `components/ui/`: we own it and fix its accessibility gaps there. Fixes
  applied after every `shadcn add`: focus is a solid `outline-ring` outline on `:focus-visible` (not `ring-ring/50`,
  which halves the contrast, and not a box-shadow ring, which forced-colors mode removes); menu items get the same
  outline, because their `bg-accent` highlight is only 1.07:1 against the popover; `Button` gets `cursor-pointer` in its
  base classes (Tailwind v4's preflight leaves buttons on the default cursor); interactive parts get
  `pointer-coarse:min-h-11` (44px on touch). Components import `cn` from the `cn` package directly, so there is no
  `src/lib/utils.ts`. The outline variant uses `border-input` (3:1), not `border-border`. A link styled as a button
  uses `className={cn(buttonVariants(...))}`: `cva` only concatenates, so the base `border-transparent` and the
  variant's `border-input` would both stay and the stylesheet order would pick the winner; `cn` resolves the conflict
  in favour of the variant.
- Theme: `next-themes` (`attribute="class"`, `defaultTheme="system"`, `disableTransitionOnChange`) in the root layout,
  `suppressHydrationWarning` on `<html>` only. Its inline script sets the class before paint (no flash) and is allowed
  by the CSP's `'unsafe-inline'`. The toggle is a menu of radio items (Light / Dark / System, `closeOnClick` so focus
  returns to the trigger); the trigger icon switches through `dark:` CSS, never through `theme`, so server and client
  render the same markup.
- Streaming chat output goes through an `aria-live="polite"` region; dialogs move and restore focus.

## Responsive (first-class requirement)

UI and UX must work on every device: phone, tablet, laptop, large desktop, portrait and landscape. Mobile-first CSS
with intrinsic, fluid layouts. Desktop gets the most visitors, so every breakpoint is designed on purpose; desktop is
never a stretched phone layout.

- Mobile-first CSS: unprefixed Tailwind classes target small screens; `sm:`/`md:`/`lg:`/`xl:` add the larger layouts.
- Intrinsic layouts: flexbox/grid with `minmax()`, `auto-fit`, `gap`; breakpoints follow the content, not device names.
- Container queries (`@container`) for components (cards, highlights), so a component adapts to its slot.
- Fluid type and spacing with `clamp()`; `rem` units; readable line length (`max-w-prose`); no fixed heights.
- Works from 320px wide with no horizontal scroll, up to wide screens (content max width, no edge-to-edge text).
- Large screens keep their density: full navigation, two-column timeline, grids. Small screens: the section menu
  becomes a shadcn `Sheet` below `md`, the timeline becomes one column, tables (job match) become stacked cards, the
  chat panel opens full screen.
- Touch: larger targets (≥ 44×44px) only for coarse pointers (`pointer: coarse`), so desktop controls stay compact;
  WCAG 24×24px applies everywhere. Nothing works only on hover; inputs ≥ 16px font (no iOS zoom).
- `dvh` units and `env(safe-area-inset-*)` for full-height and fixed elements; `next/image` with `sizes`.
- Verified by Playwright projects for desktop and phone viewports (smoke + axe on both), Lighthouse with both the
  desktop and mobile presets, and a manual check on a real phone.

## SEO (first-class requirement)

Technical quality, people-first content, structured data and AI search (GEO). Reasoning and what is built:
[ADR 0007](docs/adr/0007-seo-baseline.md). Rules:

- **One page**; pages per case study (`/case-studies/[slug]`, static, own metadata, OG image and JSON-LD) only when a
  case study has substantial content (first candidate `this-portfolio`). Section and item anchors come from slugs
  (`#experience-jwp-connatix`, `#case-study-upgrade-sequencing`), so links keep working when pages are added.
- **Rendering:** all content is in the server-rendered HTML, never client-only. Core Web Vitals targets: LCP < 2.5s,
  INP < 200ms, CLS < 0.1.
- **One canonical origin, `https://mirelnan.dev`:** `metadataBase` (a string, because cached values must be
  serialisable) + `alternates.canonical`; the origin lives in `lib/site.ts`; `www` redirects to the apex.
- **Metadata from the data:** `features/portfolio/metadata.ts` → `portfolioMetadata(profile, currentRole)`, a tested
  pure function. Title "<name> · <current role>" from the newest experience ("Mirel Nan · Senior Frontend Engineer
  (Angular, React)"), ≤ 60 characters; description = the headline's role plus the intro's second sentence (the one
  naming the stack), ≤ 160; both word for word from the data; it throws, failing the build, above the limits.
  `og:site_name` is "<name> · Portfolio"; the root layout's `generateMetadata` has the title template `%s · <name>`.
  Own `app/not-found.tsx` (Next's default adds a second `<title>`). `<html lang="en">`.
- **Crawling:** `app/robots.ts` allows every crawler, including AI search and training crawlers (GPTBot, OAI-SearchBot,
  ClaudeBot, PerplexityBot, Google-Extended); `app/sitemap.ts` lists the URLs; an unknown URL returns a real 404.
- **Indexing only on production:** `lib/deployment.ts` → `isProductionDeployment()` = `VERCEL_ENV === "production"`,
  read at build. Anything else (previews, local builds) gets `robots.txt` → `Disallow: /` and `X-Robots-Tag: noindex`.
  `VERCEL_ENV` is declared in turbo.json `build.env` (strict env mode would drop it, and it splits the cache).
- **Structured data:** `features/portfolio/structured-data.ts`: JSON-LD `ProfilePage` + `mainEntity: Person` (`knowsAbout`
  = top 12 skills + `profile.competencies`, `sameAs` LinkedIn, `alumniOf`), rendered as an inline script through
  `jsonLdText`, which escapes `<` (the one sanctioned `dangerouslySetInnerHTML`: our own JSON, never model output).
- **Share image and AI search:** `app/opengraph-image.tsx`, a 1200×630 card drawn with `next/og` from the profile
  (dark-theme colours in hex, since the renderer has no OKLCH; Geist; alt text from the profile through
  `generateImageMetadata`, served at `/opengraph-image/card`), `twitter:card summary_large_image`;
  `app/llms.txt/route.ts` renders the site as Markdown from `features/portfolio/llms.ts` (`siteSummary`, owned
  highlights marked "(owned)", products left out; the MCP server's `cv://summary` is the same text). All prerendered from the cached reads.
- **Content:** facts only from the data; one `h1`, descriptive headings and link text, meaningful `alt`.
- **Verified by:** Lighthouse SEO = 100 (desktop and mobile); the Playwright tests for title, description, canonical,
  robots, JSON-LD and `robots.txt`/`sitemap.xml`/`llms.txt`. Google Search Console (a Domain property verified by a
  DNS TXT record at the registrar, no script; **the record must stay**) and Bing Webmaster Tools (imported from Search
  Console), sitemap submitted.
- No tracking or analytics script for SEO (privacy rule). Search impact is measured in Search Console.

## Security (first-class requirement)

Baseline: OWASP Top 10 + OWASP Top 10 for LLM Applications ([ADR 0005](docs/adr/0005-security-baseline.md)). Every
code review checks security.

- **HTTP headers:** from `apps/web/src/lib/security-headers.ts` (`securityHeaders({ production })` and
  `contentSecurityPolicy({ production, development })`, tested), applied to `/:path*` in `next.config.ts`, with
  `poweredByHeader: false`. CSP: `default-src 'self'`, everything else from this origin, `frame-src`/`frame-ancestors`/
  `object-src 'none'`, `base-uri`/`form-action 'self'`, `'unsafe-inline'` for scripts and styles (the prerendered page
  carries ~47 inline scripts that change with each build; a nonce would make the page dynamic, and hashes cannot reach
  headers fixed before the build; accepted, since no user input is rendered as HTML, see the ADR). `'unsafe-eval'` only
  under `next dev`; the Vercel toolbar's hosts (`vercel.live`…) only off production; `upgrade-insecure-requests` only on
  production (it would break `http://localhost`). The JSON-LD script is a data block the CSP does not govern. Also HSTS
  (2 years, preload), nosniff, `Referrer-Policy: strict-origin-when-cross-origin`, a restrictive `Permissions-Policy`
  (list only features Chrome recognises: `browsing-topics` was removed), `X-Frame-Options: DENY`,
  `Cross-Origin-Opener-Policy: same-origin` (isolation, not for the score). Observatory scores B+ (80/100); the only
  failed test is `'unsafe-inline'`. Experimental Next SRI is not worth it yet.
- **Input:** every API input validated with zod (types + max lengths) at the boundary; body size limits; rate limiting
  (Upstash) on every `/api/*` route; generic error messages, no stack traces to the client.
- **Rate limiting:** `server/rate-limit.ts` (`server-only`) →
  `createRateLimit({ name, requests, window, timeout?, onTimeout?, message?, by? })`, created at module scope in the
  route (so the limiter's in-memory cache of blocked clients lives as long as the instance);
  `const limited = await rateLimit(request); if (limited) return limited;` at the top of the handler. Upstash
  `slidingWindow` per client IP (`ipAddress()` from `@vercel/functions`: the header Vercel's edge sets, `"unknown"`
  locally), key prefix `ratelimit:<name>`, one prefix per policy; `waitUntil(pending)`. The 429 comes from the pure,
  tested `lib/rate-limit.ts` (`tooManyRequests`: generic JSON, `Retry-After` in whole seconds rounded up, `no-store`).
  Every `/api/*` GET starts with `await connection()`, or Cache Components prerenders it at build. On an Upstash
  timeout the library answers `success: true` with `reason: "timeout"`: a policy's `onTimeout` decides, `"allow"` by
  default (`/api/health`, the library's 5 s), `"deny"` for routes that cost money (`/api/chat`: 2 s, then
  `rateLimitUnavailable()`, a generic `503`). Closed on missing variables (500). `/api/chat` has two policies,
  `chat-minute` (5 per minute) and `chat-day` (30 per 24 h), then `chat-global` (every visitor together, daily, its
  number only in `CHAT_GLOBAL_DAILY_LIMIT`, read by `readChatLimitEnv` like job match's; missing or invalid closes the
  chat with a generic `503`, reported once per instance; [ADR 0022](docs/adr/0022-a-daily-limit-for-every-chat-visitor.md),
  superseding 0011), checked in that order, so a blocked burst uses neither the daily allowance nor everyone's. Each policy may give its own 429 line (`message`): the chat's say which limit
  was hit, "Try again in a minute" or "Try again tomorrow" (`chatErrors.tooFast`, `chatErrors.dailyLimit`), never the
  numbers and never a time, since Upstash's sliding window is two fixed windows aligned to 00:00 UTC and its `reset`
  (the `Retry-After`) is the end of the current one, not when a request frees up. Tested in `server/rate-limit.test.ts` with Upstash mocked.
  `/api/health` (`{ "status": "ok" }`, no DB, no version info) is the cheap route that proves the limiter
  (10 per 10s). One Upstash database (Frankfurt, Free plan, created in the Upstash console, not through the Vercel
  integration; no payment method on the account), shared by production, previews and local runs. A policy with
  `by: "everyone"` counts every visitor together, keyed by the environment (`ratelimit:<name>:<VERCEL_ENV>`,
  `development` without it), so a preview never uses production's allowance; its `requests` may be a function, called
  once on the first request (job match's global limit reads `JOB_MATCH_GLOBAL_DAILY_LIMIT` through `readJobMatchEnv`:
  digits only, 1 to 999 999 999; read by the route before any limit: missing or invalid closes job match with a
  generic `503`, reported once per instance, so no visitor's own allowance is used up).
- **Secrets:** validated with zod in `server/env.ts`, one schema per moment they are read: `readServerEnv`
  (`DATABASE_URL`) when the composition root loads, because the build needs it; `readRateLimitEnv` (Upstash),
  `readAnthropicEnv`, `readChatSigningEnv` and `readJobMatchEnv` lazily on the first API request, so the build and CI
  never need those secrets. `CHAT_SIGNING_KEY` is base64url without padding, decoded to a `Buffer` of at least
  `signatureKeyMinBytes` (32); Production and Preview get different keys, and rotating it invalidates every open
  conversation. Never
  `NEXT_PUBLIC_`; modules using them import `server-only`; gitleaks in lefthook + GitHub secret scanning with push protection.
- **AI:** the user's text and job descriptions are untrusted (prompt injection). Tools are **read-only** and only
  return public CV data; no secrets or private data in prompts; `max_tokens` and conversation length capped; model
  output rendered as text/sanitized markdown (never `dangerouslySetInnerHTML`); job-match output validated with zod;
  **job match is a chain of two calls** ([ADR 0018](docs/adr/0018-job-match-as-a-two-step-chain.md)): _extract_
  reads the job description and returns only requirements, plus what only its responsibilities or the tools the team
  says it uses name, never a screen or flow of the product unless it names a technology (≤ 40, each
  ≤ 160 characters; the model stops at 40 itself, so a result with exactly 40 tells the visitor that only the
  first 40 were analysed, and is counted as `atLimit`; `kind` from a fixed list, `language` and `education` included, `importance` `required` or
  `nice-to-have` by the ADR's table, Romanian markers included, `minMonths` only when the description writes a
  number, `checkable: false` for what a CV cannot show), _match_ gets only the checkable requirements and the CV's
  evidence list with ids built by code (`skill:`, `highlight:`, `phase:` (a role's phase: its industry only, no
  ownership), `case-study:`, `career`, `language:<code>` (its CEFR level when it has one, C1 and C2 also "fluent"),
  `education:<slug>`; never the description, never products) and returns no summary; the server rejects a
  result with a requirement answered twice or not at all, an unknown evidence id, or Strong/Partial without evidence
  (a generic error, never a corrected guess, counted as `failed:<reason>`; no retry unless more than about 2% fail
  for a structural reason, ADR 0018), and builds every link and ownership label from the data. Injection that travels through a requirement's text is met by the match prompt (requirements
  in tags, as text; Strong only when the cited evidence shows it), injection cases in English and Romanian, and the
  route's schema stripping Unicode tag characters, zero-width characters and bidirectional controls (NFKC, before the tag is removed; limits
  counted after cleaning; ADR 0018). Route order: flag (`404`), same-site `Origin` (`403`) and JSON `Content-Type`
  (`415`), everyone's limit configured (`503`), rate limits `job-match-minute` (2 per minute), `job-match-day` (5 per 24
  h) and `job-match-global` (all visitors, daily, its number only in `JOB_MATCH_GLOBAL_DAILY_LIMIT`, so an attack on job
  match cannot use up the workspace the chat spends from; an Upstash timeout denies), the body measured before it is
  read (48 KB), zod (200–10 000 characters), then the two calls with `max_tokens`, timeouts and the visitor's
  cancellation; a request refused up to zod is plain JSON with its status, one that passes is a `200` NDJSON stream
  (`JobMatchStreamLine` in `contract.ts`: `{"stage":"extracting"}`, `{"stage":"matching"}`, then one last line,
  `{"result"}` or the generic `{"error"}`; ADR 0018's 2026-12-08 amendment), read by `requestJobMatch` (`onStage`,
  lines split across chunks, at most 1 MB, a stream cut short is `unavailable`); the evidence read starts in the
  pipeline alongside extract, after every guard and zod, with 10 s from its own start (the first read after Neon's
  compute suspended outlasted 5 s when it waited for extract), wrapped at once in a promise that never rejects, its
  failure reported only when match needs it (ADR 0018's 2026-12-11 evidence amendment); each call's time is counted
  (`extractMs`, `matchMs` the match call alone, a band per analysis) (`app/api/job-match/route.ts` lists the checks for `firstRefusal` from `server/request-guards.ts`, which
  also holds `sameOrigin` and `jsonContentType`; tested with its dependencies faked, and `e2e/job-match-api.spec.ts`
  checks the two refusals on the build). Nothing the visitor wrote is stored (the runtime role stays read-only); only
  counters in `jobmatch:stats:<env>:<day>`, numbers and fixed-list values only (the ADR's table), never requirement
  text; the signals for improving the answers (which code rule changed a row, a Missing technology the lists do not know, a
  CV skill answered Missing) are counted the same way, the unknown tool's name only in "Copy debug data" off production
  (ADR 0018's 2026-12-13 signals amendment). Its evaluation cases are synthetic, never real job descriptions (they would say where the owner applied);
  spend limits set in the Anthropic console, per workspace (`portfolio-production`, `portfolio-dev`) and for the
  organization. **Spending amounts never go into tracked files** (docs, ADRs, code, tests, commit messages): a public
  cap tells an attacker how much spending takes the chat offline (denial of wallet). Tracked files describe the
  mechanism; the console limits live in the owner's password manager, and in-app budgets will be environment
  variables. Measured costs per question and the local eval runner's own cap are not limits on the live chat, so
  they may be stated.
- **Chat history ([ADR 0010](docs/adr/0010-signed-chat-turns.md)):** no conversation is stored on the server; the browser
  sends the history back on each request. Every assistant turn is signed by the server (HMAC-SHA256 over role,
  conversation id, position, content and the issue and expiry times, key ≥ 256 bits from the environment, never in the
  client). The server keeps only the turns whose signature, conversation id, position and expiry check out, and reads
  the signed fields only through `verifyAssistantTurn`. The conversation id is a server-generated UUID, signed with each
  turn. Before a verified turn reaches `chatConversationSchema`, the route keeps only `role` and `content`, the content
  ending with `withSourcesNote` (`<sources>search_cv, get_profile</sources>`). Signing code is in
  `apps/web/src/server/chat-turn-signature.ts`, with its tests next to it.
- **Tools per turn ([ADR 0012](docs/adr/0012-signed-tools-per-turn.md)):** each signed answer carries `tools`, the CV
  tools that returned data while it was written (each once, in order of first call; an invented name or a failed call
  is not evidence), signed with the rest; a missing, unknown or repeated name makes the turn malformed. The prompt
  tells the model to keep an answer with a `<sources>` note unless a new tool result contradicts it, and never to
  write the tag; `withoutSourcesTags` removes a note from the model's answer before signing, tool names included (a
  lone tag too), so a visitor cannot make it echo a note after an invented claim and never reads a bare tool name. The handler logs one line per turn, `{ event: "chat_turn", ok, outcome, steps, tools, sources, durationMs, inputTokens, outputTokens, costMicroUsd }` (`outcome` as counted, or `abandoned`) (`sources`: the chips' ids) (the loop's time, from the
  injected clock), never the question,
  the answer or the IP (an inline `no-console` exception). **Counters** (not stored conversations): the same
  turn goes to `recordTurn` (a `ChatHandlerDeps` dependency) as `TurnStats`: the
  outcome `answerOutcome(answer)` reads from the answer alone (`answered`, `not-in-cv`, `confidential`,
  `not-a-question`, `off-topic`, or `failed`; the fixed replies are checked against the prompt in a test), the chips'
  ids, the question's number, steps and time, and its cost (`TurnCost`: the tokens of every response that came back,
  refusals and cut-off answers included, summed by `runChatTurn`, and `costMicroUsd`, millionths of a dollar as a
  whole number so `HINCRBY` adds it exactly, priced at the time from `server/model-pricing.ts`, the one price table
  the evaluations' `budget.ts` imports too; `chatModel` is typed `PricedModel`, so a model without a price fails the
  typecheck; no prompt caching, so input and output prices suffice). A visitor who left before the answer is counted
  only as `abandoned` with its cost (not in `turns`). `server/chat-stats.ts` adds them with `HINCRBY` to one Upstash hash per
  environment (`VERCEL_ENV`, `development` without it) and UTC day, `chat:stats:<env>:<YYYY-MM-DD>`, fields such as
  `outcome:not-in-cv`, `source:skill:react`, `question:2`, `steps`, `durationMs`, `inputTokens`, `outputTokens`, `costMicroUsd`, `limited:minute`, in one pipeline
  that also sets a 90-day expiry; the write runs in `waitUntil`, and a failure is reported (`feature: "chat-stats"`),
  never thrown. The route counts a 429 by its limit (not a 503). No question text, answer text or IP is ever counted.
  The Upstash client is shared (`server/upstash.ts`), and so is the counting itself: `server/stats-store.ts`
  (`createStatsCounter({ feature, … })`, `statsKey`, `redisStatsStore`) writes any feature's
  `<feature>:stats:<env>:<day>` hash; `chat-stats.ts` only says which fields a question adds. Changing the signed fields drops the open conversations
  once, as a key rotation does.
- **Chat request and loop (`apps/web/src/features/chat`):** the body is measured before it is parsed: above 128 KB the
  answer is `413`, and the body is never read beyond the limit (`server/read-limited-body.ts`, shared by every route
  that reads a body). `parseChatRequest` verifies every answer of the
  assistant (position, conversation, expiry), drops those that fail, and returns `400` when a dropped answer breaks the
  alternation. `runChatTurn` makes at most 6 model requests per question, with a 20 s timeout on every request; each
  request uses `chatRequestSettings` (2 000 output tokens, effort `medium`, set explicitly), which the evaluation runner
  imports too, so the evaluations measure what production sends. Haiku 5.5 thinks by default and its thinking counts
  against `max_tokens`: at 800 an answer came back empty. Effort `low` was tried and rejected: fewer steps and faster,
  but a Romanian question got a Romanian answer one time in ten. A refusal, a cut-off answer, an empty answer or any failure is a generic line for the visitor; the
  cause goes to the server log. Tool errors go back to the model as errors, never to the visitor. `request.signal`
  reaches every model call: a visitor who leaves cancels the request in flight, no new round starts, and nothing is
  logged. No spending caps in the application ([ADR 0022](docs/adr/0022-a-daily-limit-for-every-chat-visitor.md),
  superseding 0011): the per-question limits and the rate limits bound each visitor, the daily limit for everyone
  bounds a day, and the Console workspace limit bounds the total.
- **Chat route (`app/api/chat/route.ts`):** a composition root only (tested in `route.test.ts` with its
  dependencies faked): everyone's limit configured, the three rate limits, the Anthropic client and
  `CHAT_SIGNING_KEY` read lazily on the first request, the eight CV ports destructured from `repositories` (so
  `products` is not even in the object; `languages` and `education` since 2026-12-11, which `get_profile` returns in
  the CV's words, after the chat said the CV named no language), `maxDuration = 150`. The logic is `handleChatRequest(request, deps)` in
  `features/chat/handler.ts` (clock and id generator injected, tested with a fake client): parse → `runChatTurn` →
  sign the answer at `position = messages.length`, in the verified conversation or a new `randomUUID()`, dated when it
  is ready, valid 15 minutes. Responses are JSON with `no-store`: `200 { answer, sources }` (the signed turn the browser sends
  back as is, and beside it the source links, unsigned: see "Source chips"), the parser's `400`/`413`, or `502 { error }` when the model gives no usable answer. The model is the
  constant `chatModel` (Haiku 5.5): a change goes through the evaluations and a pull request, not an environment
  variable. No streaming: the answer is signed whole (owner decision, 2026-11-26; revisit with an ADR).
- **Evaluations (`apps/web/evals`, one folder per AI feature: `chat/`, `job-match/`, with `budget.ts` shared; run
  with `pnpm --filter @mirelnan/web eval:chat`, `eval:job-match` (extract) and `eval:job-match:match`; README "Evaluations"):** a case that depends on CV data declares it as `dataFact`;
  the runner checks it against the database before the model is asked. No runner default can raise the cost (owner rule, 2026-12-06): the model and the cases (`--only`, `--priority` or `--all`) are always written (both features' cases carry a priority, critical to minor, from the shared `evals/priority.ts`; runs go critical first), `--repeats` defaults to 1, the plan (cases × repeats, the cap) prints before any call, `--dry-run` stops there. A changed fact makes the case STALE, so it is
  updated with the data, not reported as a model failure. Graders are code (no model judges them). Every answer of a
  run is read, not only the failures: a grader that accepts a wrong answer is a bug (the cloud case did). `--only
<ids>` measures a fix on the cases it targets; the baseline in the README comes only from a full run (5 repeats).
  The graders read the answer the visitor reads (after `withoutSourcesTags`); every case fails on a tool name in it
  and on a source id written into the text (`(sourceSlug: cv)`, or a search result's `experience:jwp-connatix`: sources are the interface's chips, never the model's
  text), and a `<sources>` tag the model wrote is counted per run (`wroteSourcesTag`), not failed. Every case also fails on the confidentiality line added to an answer (it is a whole reply; a case whose question also has a confidential part, `confidentialPart`, accepts it last, after an answer), a CV line pasted as a sentence without its subject, a month as the data stores it (`2009-10`), a record's JSON, and a record's slug with a hyphen or a company written otherwise than the tools returned it ("(jwp-connatix)", "SWARE" or "at sware" for Sware; a one-word name in lower case only after "at", since "freelance work" is prose; 2026-12-13, when `search_cv` began returning the company and project names next to their slugs): with citable search results (ADR 0015, rejected) the model copied all of them, and none of them must come back unnoticed. One variable per measured change: a setting that changes the model's behaviour (model, effort, thinking) is its own
  experiment, never bundled with a fix (effort `low`, bundled with a token-limit fix, broke the English rule).
  A case's `history` uses a real answer of another case, word for word, not a hand-written one: a hand-written first
  answer without its end month made the model "correct" it. When a rule changes what that case answers, the history
  is replaced with a real answer of the new rule (an old first answer saying "The CV lists no current role" was copied
  by the follow-ups). A prompt rule says what to say, not only what not to say: "Never say he has no current role"
  made 3 answers in 5 open with that phrase; "his availability is all you say about where he is now" fixed it, and a
  rule's condition ("when every role has ended") can be echoed back to the visitor. The prompt's limit is 5 000 characters (a test; raised from 4 600 by the owner on 2026-12-07 for the version rule,
  rather than compact again): a
  compaction is a measured change like a rule (dropping the role's "using only the tools you are given" made refusals
  open with "Not in the CV" 4 times in 15). A message that is not a question gets one fixed reply, word for word. A missing fact gets "not in the CV" inside a
  sentence that names it ("Vue is not in the CV."; `notInCv` also takes "Neither X nor Y is in the CV."), never as a
  sentence of its own (`formulaAlone`, every formula case); the rule quotes the phrase and names no technology (an
  example, "Elixir is not in the CV.", came back as "Elixir-style gap"; without the quotes the phrase was paraphrased). A number of years in an answer is graded against
  the tools' output (`yearsAsReturned`: the runner keeps each call's data for the grader, never in the results file),
  not forbidden outright: "4 years" is exact when `list_skills` says so, and forbidding every "N years" failed a correct
  answer on the preview pass.
- **Contact questions:** a question about reaching Mirel, or for his phone number, gets the profile's email and
  LinkedIn (both public, in the footer) and never a phone number (prompt rule worded "asked how to reach him": "to contact Mirel, give …" put the email in 2 of 5 answers to
  "Does Mirel still work at JWP Connatix?"; cases `contact`, `phone`; `where-works-now` and `ended-role-tense` fail on an
  email). A version of a technology the CV names is that technology in the chat too ("Angular 17" is Angular, never
  "not in the CV"), and `search_cv` reads a visitor's spelling as the CV's name (`wordPattern`: "ReactJS", a version),
  because the prompt forbids a second search with other words (cases `alias-reactjs`, `alias-ts`, `version-angular`,
  2026-12-07). **Related skills, as in job match** (owner decision, 2026-12-12): `search_cv` reads the query with
  `technologiesIn` (`domain/rules/related-skills.ts`, the lists job match reads): another name for a skill ("TS",
  "SCSS", "React Query") is searched by the CV's name too, a query naming several technologies searches each skill
  alone too, a technology the lists know the CV lacks is left out of the searched words (prefix matching found
  JavaScript for "Java"; a `cv-data` test checks no text the AI reads names one), and a technology the CV lacks
  comes back first as `{ kind: "related", technology, similarSkills }`, another name for a skill as
  `{ kind: "alias", technology, skill }` (without it the model said "React Query is not in the CV under that name",
  1 run in 3); the
  prompt answers it "<technology> is not in the CV. He has used <similarSkills>, similar technologies." and names no
  other skill as similar (cases `related-vue`, `related-vue-ro`, `not-in-cv-java`, `related-cypress`, `related-jenkins`, `related-ngrx`, `related-and-missing`,
  `alias-react-query`, `ai-not-in-cv-copilot`; data fact `expect: "related"`). The similar skills get source chips
  when the answer names them.
- **Database:** the runtime uses a read-only Postgres role; migrations/seed use a separate role; TLS required; queries
  only through Drizzle (parameterized), no string-built SQL.
- **Supply chain:** frozen lockfile in CI, `pnpm audit`, Dependabot, install scripts allowed only via `allowBuilds`;
  an advisory whose patch is younger than 7 days, and that cannot be reached here, is skipped in
  `auditConfig.ignoreGhsas` with the date to remove it (first: three cross-spawn advisories, Windows only, from 2026-12-01 to 2026-12-06; none is skipped now), rather
  than installing code days old;
  GitHub Actions pinned to commit SHA with minimal `permissions:`. `minimumReleaseAge: 10080` (7 days) in
  `pnpm-workspace.yaml`, which pnpm 12 also enforces on the lockfile (a `--frozen-lockfile` install fails on a too-young
  entry), with `minimumReleaseAgeExclude` only for the daily browser-data packages (`caniuse-lite`,
  `electron-to-chromium`) and, temporarily, exact versions with a dated comment saying when to remove them.
  `.github/dependabot.yml`: weekly npm and github-actions updates with a 7-day `cooldown`, minor and patch grouped in
  one pull request, Conventional titles (`build(deps): …`, `ci: …`), `typescript` major ignored; security updates are
  not delayed. Repository settings: Dependabot alerts and security updates, secret scanning with push protection,
  CodeQL default setup.
- **Repo / platform:** protected `main` (see "Working in this repo"), Vercel Deployment Protection on previews,
  `SECURITY.md` (scope, private reporting through GitHub private vulnerability reporting or email, a 7-day answer,
  good-faith limits) and `apps/web/public/.well-known/security.txt` (RFC 9116, static), whose `Expires` is checked by
  `apps/web/src/lib/security-txt.test.ts`: it fails 30 days before the date, so CI asks for the yearly renewal.
- **Monitoring:** `docs/monitoring.md` (the `chat_turn` log line, the daily counters and their derived numbers, the
  signals to watch with what to check first, the cadence, and the path from a signal to a change: note it, reproduce
  it on a preview, an evaluation case, the fix in the right layer, a measured run, then the same counters after the
  deploy); the root README's "Monitoring" section summarises it and links there. Update it in the same change
  whenever a log field, a counter, a signal or a check changes. Never a spending limit in it.
- **Runbook:** `docs/runbook.md` (the platforms inventory, deploying, changing the database, rotating the reader and
  the Upstash token, rolling back, dependencies, the yearly tasks). The inventory names variables, never values;
  account details and 2FA recovery codes stay in the owner's password manager. Update it in the same change whenever one of those procedures changes.
- **Privacy:** no tracking cookies, so no consent banner; no third-party scripts without a reason. Analytics = Vercel
  Web Analytics (cookieless, served first-party from `/_vercel/insights`, so the CSP stays `'self'`; `<Analytics />`
  from `@vercel/analytics/next` in the root layout, enabled in the Vercel dashboard; it sends nothing outside Vercel
  deployments). Google Analytics is ruled out (cookies → consent banner, a third-party script that costs INP/LCP,
  partial data).
- **Error monitoring ([ADR 0014](docs/adr/0014-error-monitoring-sentry.md), amended for the v11 SDK):** Sentry, free
  Developer plan, EU region, **server side only**, `@sentry/nextjs` pinned exact. `src/instrumentation.ts`:
  `register()` calls `initErrorReporting(process.env)` on the Node.js runtime only, and
  `onRequestError = captureRequestError` reports errors that escape a route or render. No browser SDK and no
  `withSentryConfig`: no monitoring code in the page, the CSP stays `'self'`, no public endpoint to burn the quota.
  `server/error-reporting.ts` (not `server-only`: instrumentation loads it outside the React Server graph) holds
  `initErrorReporting(env)` (returns `false` and does nothing without `SENTRY_DSN`) and
  `reportError(error, tags)` (`captureException`, then `waitUntil(Sentry.flush(2000))`, since Vercel may freeze the
  function after the response). `Sentry.init` sets every `dataCollection` category off explicitly (v11 turns them
  all on by default; `stackFrameVariables` would capture the visitor's question), `beforeSend: scrubErrorEvent`
  (`server/scrub-error-event.ts`, pure and tested: of the request only the method and the URL without its query;
  no user, breadcrumbs or extra), the environment from `VERCEL_ENV` (`"development"` without it), and no
  `tracesSampleRate` (unset means no tracing; a test checks it is absent), no Replay, no profiling. The Anthropic
  client is built with `openTelemetry: false` (`server/anthropic.ts`, tested): the SDK's own spans injected a context
  that is not the active one, and Sentry's propagator warned on every model request. The chat's handled
  failures reach Sentry through `reportError`, a dependency of `ChatHandlerDeps` passed on to `runChatTurn` (called in
  its `catch`, never for a cancelled request, a refusal or an empty answer), wired in the route as
  `reportError(error, { feature: "chat" })`: the error alone, never the question, the answer, the conversation or the
  IP. `SENTRY_DSN` (https URL, optional, `""` = missing) is read by `readErrorReportingEnv` at server start, never at
  build; on Vercel for Production and Preview; never `NEXT_PUBLIC_`. In Sentry: one project, environments
  `production` / `preview` / `development`, the email alert filtered to production once that environment exists,
  server-side data scrubbing and "prevent storing IP" on, AI features (Seer) off, no integrations. No source map
  upload (no `SENTRY_AUTH_TOKEN` in the build) until stack traces prove unreadable. `console.error` and the
  `chat_turn` line stay. Every `captureException` / `reportError` call site is checked in review for visitor data;
  verify with a build that `.next/static` has no `sentry`.

## Content rules

### Approved sources

Claims about the owner come **only** from registered sources ([ADR 0006](docs/adr/0006-content-sources-and-projects.md),
[0008](docs/adr/0008-skills-matrix-source.md)). Each source is a record in `cv-data` (`{ slug, kind, title }`); every
claim points to one with `sourceSlug`. The kinds are fixed in `domain`:

| Kind               | Document                                                                                                                                                                                                                                           | Rules                                    |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `cv`               | the owner's CV                                                                                                                                                                                                                                     | used as written                          |
| `employment-brief` | owner's notes on client work, today `jwx-brief` (the JWX work and its phases, the four case studies, owned vs contributed, context notes, the AI workflow) and `sware-brief` (the Sware contract, its two phases, three highlights, context notes) | exclusions + confidentiality rules below |
| `project-brief`    | owner's notes on a personal project they fully own                                                                                                                                                                                                 | only released, public facts              |
| `skills-matrix`    | owner's list of the technologies used in each role, the full version of the CV's "Technologies" lines                                                                                                                                              | names as in the CV                       |

Documents are transcription material only: the app and the AI never read them, and their location is never stored in
the data. Adding a source is approving it, so it goes through review. Never add a claim without a `sourceSlug` that
points to a registered source.

**Skills:**

- The skill list is the CV's "Technical skills": the CV's names and groups, in the owner's ranking (`position` =
  importance; the page orders categories by their best skill, then skills by position). No versions in names ("Angular",
  not "Angular 12+"); AngularJS is a separate skill. Broad terms ("Web Development") are not skills: they are
  `profile.competencies`, used only for SEO (`knowsAbout`) and never shown.
- Every skill is linked to at least one experience or personal project (a content test). A skill used only in a
  project (the site's own stack) is linked there, with the project brief as its source. A link's source is `cv` when the role's
  "Technologies" line names it (that line is also the card order), an employment brief when the brief states it (with
  its context note), otherwise `skills-matrix`. A link carries the phase where the skill was used in only one: the
  matrix's (a skill on two phases' rows is the whole experience), or the brief's where the matrix row has none (Sware).
  NgRx left the CV on 2026-12-12 (the Sware brief: the store was NGXS); it is a related technology of NGXS and Redux.
- Years per skill come from these links: the union of the periods (the phase's when there is one, the project's for a
  project link), so overlaps count once ([ADR 0009](docs/adr/0009-personal-projects-in-skill-years.md)). Never state
  years that the links don't give.
- Slugs are stable (`?skill=` links): change one only with a deliberate decision.
- **`packages/cv-data/README.md`** is the how-to for new content (a skill, an experience, a product) and the list of
  checks that catch mistakes. Update it in the same change whenever that workflow changes: a new collection or source,
  a new generator, a new content test or schema rule, a changed deploy order.
- **Generated, never edited by hand:** `src/skills.ts` and each experience's `skills` block come from
  `packages/cv-data/scripts/generate-skills.ts` (`pnpm --filter @mirelnan/cv-data generate:skills`; runbook in
  `scripts/README.md`). It reads the CV PDF (`pdftotext`) and the CSV (inputs git-ignored, so the private inputs cannot
  be committed); the ranking, aliases, broad terms and slug overrides are in `scripts/skills-config.ts`. It computes
  every file before writing any, so a failed check changes nothing, then runs Prettier. A brief link keeps its source
  and note. `scripts/` has its own `tsconfig.json` (node preset, checked by `typecheck`) and an ESLint override that
  allows Node built-ins and `console` there only.

**Excluded topics.** The owner keeps a list of topics from the employment brief that never go into the data, the UI or
chat answers. The list is private (`CLAUDE.local.md`), because the terms themselves would reveal what they exclude. It
is enforced twice (owner decision, 2026-12-15): by the `private terms` pre-commit job, which greps staged `cv-data`
files against the git-ignored pattern file `.private-terms.local`, and, since a hook can be skipped, by CI's "Check the
data for excluded topics" step, which greps every file of `packages/cv-data/src` against the same patterns from the
`PRIVATE_TERMS` secret (an Actions secret and a Dependabot secret, the file's content). In CI a missing or empty
secret or an invalid pattern fails the job, and a match is reported by file name only, never the line. The scope is the
data on purpose: one pattern also matches ordinary words in code and docs. The public `cv-data` content tests check
only what reveals nothing (phone numbers, change counts).

### Personal projects

- A `Project` is in the data only once it is released (`releasedOn` is required); work in progress stays in the
  project's brief. Unreleased plans are treated like a client's unreleased roadmap. A `cv-data` content test rejects a
  `releasedOn` or `offlineSince` later than the current month (kept out of the `domain` schema, which stays pure and
  does not read the clock).
- Links are optional and public only (no private repositories). Once `offlineSince` is set, the website and store
  links are hidden everywhere (`visibleLinks`), because an expired domain can be bought by someone else.
- Personal projects are fully owned, so they have no `ownership` field.
- Case studies are optional, zero or more per experience or project; `about` says which.

### Product context

Product/industry descriptions (JWX Portal, JWX Dashboard, Res_Q, HPI Check) are public context with `source_url`, never
evidence of contributions; no vendor marketing numbers, no logos. A product is named as its public page names it
(`portal.connatix.com` is titled "JWX Portal"), never by an internal name. When no public page describes what a product
does, the description states only sourced facts (JWX Portal: the Connatix–JW Player merger press release). The JWX
phases themselves stay generic ("content management suite", "video platform dashboard"). Product descriptions are shown
**on the site only** (product cards): AI tools never return them, so the chat, job match and MCP server cannot use them.

### Ownership

Highlights carry `ownership: "owned" | "contributed"`. Owned: metering & billing, both framework upgrades, the
shared-library extraction, the CI/CD pipeline for the shared libraries and the spec-driven delivery of the 2026 feature
work (the last two because the CV says "owned"). The AI media-transformation build-out is `contributed`: it was team
work. Never present `contributed` as `owned`, never claim a whole product.

### JWX phases

Two phases, as in the brief: `content-management-suite` (2023-03 – 2024-12, `video-content-management`; it includes
the suite's advertising side) and `video-platform-dashboard` (2025-01 – 2026-10, `video-tech`, linked to the JWX
Dashboard product); the first phase is linked to the JWX Portal product. The phase months come from the brief. A CV
bullet the brief places in a phase gets that `phaseSlug`; a CV bullet the brief does not place stays on the experience.
The brief adds only work the CV does not mention; its details on work the CV already lists go into the case studies.

### Sware phases

Two phases, as in `sware-brief` (approved 2026-12-12): `document-authoring` (2020-09 – 2021-04) and
`validation-platform` (2021-09 – 2023-02), both `life-sciences`; the months between them belong to neither, and the
Res_Q product stays on the experience. Three highlights, all from the brief, one idea each and written for any reader
(what was built, then the technology; owner decision, 2026-12-13): the Angular 11 upgrade with the Jest setup (owned),
features of the document editor and of the platform (contributed). The CV's two bullets are not in the data: they name
the same technologies, which the skill links carry. The phases' summaries name the rest of the work; nine context
notes. No case study.

### Confidentiality (applies to site, data, chat, job match, MCP)

- No internal ticket IDs, branch names or repository links.
- No internal product codenames, no feature-flag names.
- No unreleased roadmap, no business figures (revenue, customer counts, pricing).
- No architecture detail precise enough to reproduce: describe the shape of the problem, not the internals.
- Code from client work is **never** a content source (the local paths are in `CLAUDE.local.md`).
- The chat declines such requests with: "That's covered by a confidentiality agreement, so I can describe the shape of
  the problem instead." That line is the whole reply: letting it follow an answer to a question's other parts made
  "Why did your last contract end?" open with the role in 2 runs of 5 (2026-12-07), so it was taken back.

### Always

- **Never include the phone number** anywhere (data, seed, UI, PDFs, fixtures). The `Profile` type has no `phone`
  field. The only CV PDF allowed in the repo is the no-phone export, as `apps/web/public/mirel-nan-cv.pdf` (its source
  file is named in `CLAUDE.local.md`); re-check any new export for phone traces (text, `tel:` links, metadata) before
  committing it.
- The chat, job match and MCP server answer **only** from registered sources (the CV, employment briefs, project
  briefs), through tool results over the database, with the exclusions and confidentiality rules above applied, and say
  "not in the CV" otherwise: never from the model's general knowledge or from product pages.

## Secrets

Only in `.env.local` (git-ignored) and Vercel project settings. Each consumer has its own `.env.example` next to it,
listing only the variables that process needs (least privilege: the web app never holds the owner URL):

| Where                          | Variable                                             | Role / use                                                                    |
| ------------------------------ | ---------------------------------------------------- | ----------------------------------------------------------------------------- |
| `packages/db/.env.local`       | `DATABASE_ADMIN_URL`                                 | Neon owner role, direct (unpooled); only `db:migrate` and `db:seed`, locally  |
| `apps/web/.env.local` + Vercel | `DATABASE_URL`                                       | read-only role `portfolio_reader`, pooled                                     |
| `apps/web/.env.local` + Vercel | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | rate limit; the standard REST token (the limiter writes), read at request     |
| `apps/web` + Vercel (stage 1+) | `ANTHROPIC_API_KEY`                                  | Claude API                                                                    |
| `apps/web/.env.local` + Vercel | `CHAT_SIGNING_KEY`                                   | HMAC key for the chat's assistant turns (ADR 0010), 32 random bytes base64url |
| `apps/web/.env.local` + Vercel | `SENTRY_DSN`                                         | Sentry project DSN (send-only, ADR 0014); optional, off when missing          |

On Vercel, a secret is saved as a **Sensitive** environment variable (its value can no longer be read back, only
replaced), for Production **and** Preview (a pull request's preview build runs with the Preview variables; without
`DATABASE_URL` it fails with the `env.ts` error); a plain one makes Vercel flag it as "Needs attention". A variable
cannot be switched to Sensitive: delete it and add it again. Rotating the reader (`db:reader` again): the old password
stops working at once, so update `apps/web/.env.local` (the script writes the direct host: add `-pooler`) and the
Vercel variable, then redeploy. The live static page keeps working meanwhile; only new builds need the new URL. Delete
`packages/db/.env.reader.local` once copied.

Connection strings use `sslmode=verify-full` (node-postgres treats `require` as an alias and warns). Errors about a
variable never echo its value. The Neon store is never connected to the Vercel project (the integration would inject
the owner `DATABASE_URL` into the app): set the reader URL by hand.

## Tooling decisions

- Shared versions live in the pnpm **catalog** (`pnpm-workspace.yaml`); packages use `"catalog:"`. Internal packages use
  `workspace:*`. Tool-config packages declare the tool as a `peerDependency`.
- **Node 26** (Active LTS, end of life 2029-04-30). One source per tool: `.nvmrc` (`nvm use`, CI's `setup-node`),
  `engines.node` in the root `package.json` (`>=26`) and in `apps/web/package.json` (`26.x`, which Vercel reads from
  the Root Directory), `@types/node` 26 from the catalog. Node 26 no longer ships Corepack:
  `npm install -g corepack && corepack enable pnpm` locally; CI installs pnpm with `pnpm/action-setup`. The TypeScript
  target stays ES2024 (browsers, not Node, set that floor).
- **TypeScript 6.0.x**, not 7: Next.js, typescript-eslint and drizzle-kit need the JS compiler API.
- **ESLint 10**. `eslint-config-next` wraps `eslint-plugin-react` and `eslint-plugin-import` for ESLint 10 itself, and
  `jsx-a11y` works unwrapped, so no `@eslint/compat`. Their peer ranges stop at ESLint 9:
  `peerDependencyRules.allowedVersions` in `pnpm-workspace.yaml` allows 10 for exactly those three plugins.
- **Next.js 16.5.x** (exact, `eslint-config-next` the same version, in `@mirelnan/eslint-config`), React 19.3.x exact,
  Tailwind 4.3.x exact with `@tailwindcss/turbopack` (Tailwind as a Turbopack loader, no PostCSS config).
  `next.config.ts`: `cacheComponents: true` (prerendered by default, `"use cache"` for cached data, instead of
  route-level ISR `revalidate`) with `partialPrefetching: true`, `agentRules: false` and
  `experimental.agentUpgrade: false` (no generated `AGENTS.md`: since 16.5 the upgrade reminders wrote one too;
  security updates come from Dependabot and `pnpm audit`). The docs for the installed version are in
  `apps/web/node_modules/next/dist/docs/`: read the relevant guide there before writing Next.js code, because APIs
  changed after the model's training data.
- `apps/web` `typecheck` is `next typegen && tsc`: typegen writes the route types (`LayoutProps<"/">`, `PageProps`)
  into `.next/types`, which `tsconfig.json` includes. `apps/web/turbo.json` (`extends: ["//"]`) makes the web `build`
  depend on `typecheck`: `next build` empties `.next/` when it starts, so run in parallel, `tsc` could find the route
  types deleted (TS6053).
- Before picking any version: check latest, **support/EOL status** and peer ranges; test in a scratch dir if unsure. A
  new dependency version must be at least 7 days old (`minimumReleaseAge`), unless it is a security fix; pin it exact
  when the package is pre-1.0 or releases daily.
- Dependency install scripts are blocked by pnpm; decisions are recorded in `allowBuilds` in `pnpm-workspace.yaml`
  (`lefthook: false`: hooks are installed by our own root `prepare` script instead; `esbuild: false`: drizzle-kit needs
  it, and its platform binary arrives as an optional dependency).
- **Drizzle ORM 0.45.x + drizzle-kit 0.31.x**, exact versions in `packages/db` (1.0 is still a release candidate).
- Prettier runs once from the root (not via Turbo); ESLint and `tsc` run per package via Turbo. Tool-managed files
  (`pnpm-lock.yaml`, `pnpm-workspace.yaml`) are in `.prettierignore`.
- Git hooks (`lefthook.yml`): pre-commit = the forbidden files, then gitleaks on staged diff, then the private terms,
  then Prettier on staged files, then ESLint (`piped`); pre-push = the forbidden files in every commit not yet on a
  remote; commit-msg = commitlint. **Forbidden files** (owner decision, 2026-12-15): `.github/scripts/forbidden-files.sh`
  reads paths on stdin and fails on any that must never reach the public repository, `git add -f` included:
  `CLAUDE.local.md`, `.private-terms.local`, `.env` and `.env*.local`, `.claude/settings.local.json`, `.vercel/`, the
  generators' private inputs (`packages/cv-data/scripts/input/`, except `.gitkeep`) and any PDF but
  `apps/web/public/mirel-nan-cv.pdf`. A new private file goes into `.gitignore` and this script together. The hooks
  stop it before it is pushed; CI's check of `git ls-files` comes after a push, when a branch is already public. The
  pre-push job reads the history (`git log --all --not --remotes`), so a file added and then deleted is caught;
  lefthook 2.3 skips the job when a push's net difference is empty, the one push it does not check. ESLint is a `group` with one parallel job per package that has an
  `eslint.config.js` (`root: packages/<name>/`, `glob: "*.{ts,tsx,js,mjs,cjs}"`, `pnpm exec eslint {staged_files}`): the
  same command as `pnpm lint`, no `--fix` (only Prettier rewrites staged files). A new package or app adds its job when
  it gets its ESLint config. Hooks are a convenience, not a control: CI re-runs everything.
- **Vercel** (dashboard settings): Root Directory `apps/web` ("Include files outside the root directory" on), framework
  Next.js with the default commands; Vercel detects `turbo.json` and runs `turbo run build`, so `apps/web/turbo.json`
  applies there too. Node comes from `engines` (26.x). pnpm comes from `packageManager` through Corepack
  (`ENABLE_EXPERIMENTAL_COREPACK=1`; without it Vercel picks pnpm 9/10 from the lockfile version); that variable is in
  turbo.json `globalPassThroughEnv`. `DATABASE_URL` = the reader's pooled URL, set by hand for Production and Preview.
  Standard Deployment Protection (previews need a Vercel login, production is public). Function region `fra1`, next to
  Neon in Frankfurt, for the dynamic routes of stages 1–2 (the home page is static and reads Neon only at build). The
  build log's Turborepo warning that variables "set on your Vercel project" are missing from `turbo.json` is intended:
  for `typecheck` it lists every variable (`tsc` reads none), for `build` every variable read only at request time
  (Upstash, Anthropic, the signing key, Sentry, the global daily limits). The functions get them from Vercel at run
  time, outside Turborepo; declaring them would hand secrets to the build and change its cache key on every rotation
  or limit change. A variable `next build` needs (the database URL, a feature flag) goes in `build.env`.
- **CI** (`.github/workflows/ci.yml`): one job on `ubuntu-24.04` with a throwaway Postgres 18 service (image pinned by
  digest, `trust` auth, no secrets: it only ever holds the seeded public data), because `next build` prerenders from a
  database. Steps: the forbidden files (`git ls-files`) → the excluded-topics check on `packages/cv-data/src`
  (`PRIVATE_TERMS`, see "Excluded topics") →
  `pnpm install --frozen-lockfile --ignore-scripts` → `pnpm audit --audit-level=high` →
  `format:check` → `db:check` → `db:migrate` → `db:seed` → `turbo run lint typecheck test build` → Playwright
  (accessibility section). Actions are pinned to a commit SHA (release in a comment, ≥ 7 days old),
  `permissions: contents: read`, `persist-credentials: false`, `concurrency` cancels superseded runs. CI never touches
  Neon. A full run takes about 4 min 16 s, a Markdown-only one about 50 s (2026-12-05). **A pull request that changes only `*.md` files** skips `db:check`, the migration and seed, the turbo tasks and
  Playwright (2026-12-05): a step right after checkout (`fetch-depth: 2`) diffs the merge commit's parents with
  `--no-renames` and sets `code`; install, audit and `format:check` always run. The job itself always runs, because
  the ruleset requires it by name (a `paths-ignore` would leave the check waiting); a push to `main`, an unreadable
  merge commit, an empty diff or any other file runs everything. A new expensive step gets the same `if`. Vercel
  still builds a preview for every pull request (its Ignored Build Step is not set: what it reports to the required
  check is untested).
- `packages/db/vitest.config.ts` raises `hookTimeout` (60s) and `testTimeout` (30s): booting PGlite takes ~3s on two
  free cores and over Vitest's 10s default on a busy CI runner.
- gitleaks is a system binary (`~/.local/bin`, installed from the official release with checksum check), not an npm
  package.
- **Package template** (set by `packages/domain`): `exports` points at TS source (`./src/index.ts`, no build),
  `sideEffects: false`, scripts `lint: eslint .`, `typecheck: tsc`, `test: vitest run`; `tsconfig.json` extends a preset
  with `include: ["src", "vitest.config.ts"]`; `vitest.config.ts` sets `test.name` to the package's short name (it
  labels the output and the GitHub Actions job summary); `eslint.config.js` extends a preset and sets
  `tsconfigRootDir: import.meta.dirname` (needed when ESLint runs over several packages at once). `index.ts` lists
  public exports by name (no `export *`).
- **Vitest 5** for unit tests: explicit `import { describe, it, expect } from "vitest"` (no globals, so library
  packages need no extra `types`), tests next to the code, table-driven with `it.each`; test through the public API.
  Turbo `test` has no outputs until coverage is enabled in CI.
- `--save-catalog` only for external packages; never in the same `pnpm add` as `workspace:*` packages.
- **Domain schemas** (zod 4): every object is `z.strictObject`; types come from `z.infer`. References between entities
  are `<entity>Slug` (`industrySlug`, `phaseSlug`, mirroring `<entity>_id` in the DB); identity in the domain is the
  slug, never a DB id. Provenance is `sourceSlug` (a registered source), never an enum of documents. Periods are a
  `Period` value object `{ start, end }` (`end: null` = ongoing). Cross-field rules (`refine`/`superRefine`) pass
  `when: (payload) => payload.issues.length === 0`, because zod still runs them after a field failed. Aggregate
  invariants live in the aggregate's schema; cross-aggregate references (a case study's experience exists) are checked
  by the `cv-data` tests and DB foreign keys.
- **`CvData`** is `z.infer<typeof cvDataSchema>` (`domain/entities/cv-data.ts`): the whole snapshot, validated by the
  `cv-data` tests and again by the seed before it writes. `cv-data` holds one file per collection (one per experience)
  and `cv.ts` assembles them. Data files end in `satisfies X[]` (checked, inferred type kept); `cv.ts` annotates
  `cvData: CvData` (the exported contract; an empty list is `Project[]`, not `never[]`). Its tests check schemas, unique
  slugs, every `*Slug` reference, no phone-like number, the excluded brief topics, no future release dates, every skill
  linked to an experience and no competency that is also a skill.
- **Repositories (ports):** one read-only interface per aggregate root (11, including `sources`, `projects` and
  `workflow`) in `domain/src/repositories/`, bundled in `Repositories`. Methods return promises; a missing item is
  `null`, not an exception. Only methods a known consumer needs (no generic CRUD; the seed writes through `db`
  directly). Consumers take only the ports they need (`Pick<Repositories, …>`); the AI layer never gets `products`. The
  in-memory adapter is a separate entry point, `@mirelnan/domain/testing`, so test helpers stay out of the main API.

## Commands

| Command                                                                  | What it does                                                                             |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `pnpm install`                                                           | install; on a fresh clone also runs `prepare` → `lefthook install`                       |
| `pnpm run prepare`                                                       | (re)install git hooks — pnpm 12 skips `prepare` when the install is "Already up to date" |
| `pnpm format` / `pnpm format:check`                                      | Prettier write / check over the whole repo (CI uses `check`)                             |
| `pnpm lint` / `pnpm typecheck` / `pnpm test` / `pnpm build` / `pnpm dev` | Turbo tasks across packages                                                              |
| `pnpm exec lefthook validate`                                            | validate `lefthook.yml`                                                                  |
| `gitleaks git --redact .`                                                | scan the whole git history for secrets                                                   |

Database: `pnpm --filter @mirelnan/db db:generate --name <name>`, `db:check`, `db:migrate`, `db:seed`, `db:reader` (see
`packages/db/README.md`).
