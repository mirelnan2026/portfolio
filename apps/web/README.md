# @mirelnan/web

The site at [mirelnan.dev](https://mirelnan.dev): a Next.js 16 app (App Router, Cache Components) that renders
the portfolio from Postgres. It is an inbound adapter of the layered architecture: it reads the data only through
the repository interfaces of `@mirelnan/domain`, wired once in `src/server/container.ts`, and never imports Drizzle,
`pg` or `@mirelnan/cv-data` (an ESLint rule enforces it).

## Structure

```
src/
├─ app/                    routing only: layout, page, 404, the error pages (error.tsx inside the site,
│                          global-error.tsx when the root layout fails), /accessibility, robots, sitemap,
│                          the share image, /llms.txt, /api/health; /api/job-match is a composition root
│                          (flag, guards in order, the evidence's six ports, the model, the counters);
│                          /job-match is the page, behind the same flag (a ternary: off, `notFound()`);
│                          /mcp is the MCP server's documentation, behind MCP_ENABLED (a ternary, as
│                          /job-match); /api/mcp lists the MCP server's guards (flag, Origin, JSON, everyone's limit
│                          configured, the instance gate, everyone's limit before the client's) and wires
│                          its own cached reads into the handler, and cv://summary through siteSummary
├─ features/portfolio/     the portfolio feature
│  ├─ queries.ts           every read, cached ("use cache" + cacheLife("max")), server-only
│  ├─ *.ts                 pure, tested helpers: highlights, timeline, skills, case studies, metadata,
│  │                       structured data, llms.ts (siteSummary: /llms.txt and the MCP server's
│  │                       cv://summary), format (years, durations, tenure)
│  └─ components/          the sections; Server Components unless they need the browser; for-developers.tsx
│                          is the last one (the MCP card through children, the repository's card)
├─ features/chat/          the chat: request.ts parses and verifies the request before the model,
│                          turn.ts runs the tool-use loop (timeout, step limit, cancellation, generic errors),
│                          handler.ts turns one request into a signed answer and its source links
│                          (ADR 0016; tested with a fake client);
│                          messages.ts holds the error lines both sides know, client.ts the browser's pure logic
│                          (request body, reading a reply, limits, the elapsed time), suggestions.ts the
│                          "Try asking" questions (each an evaluation case), components/chat-panel.tsx the panel,
│                          and components/source-chips.tsx the links under an answer
├─ features/job-match/     job match (ADR 0018): extract.ts and match.ts build each call's request (the same
│                          object production and the evaluations send) and read its response through
│                          structured-response.ts: only a complete answer that passes the schema counts, a
│                          failure named, never repaired; extract merges repeats, match runs checkMatch against
│                          what was sent (the years check included); the match call writes no text;
│                          request.ts reads the body (48 KB at most), cleans the description and only then
│                          measures it (200 to 10 000 characters), each refusal a named Result failure;
│                          model.ts is the JobMatchModel port (extract, match: a checked value or a named
│                          failure) and its Anthropic adapter (30 s per call, one retry; a timeout, an API
│                          error or a cancellation becomes a failure with no tokens); extract also says when
│                          the model listed as many requirements as it may (atLimit); evidence-links.ts
│                          adds each cited record's place on the home page to its view (labels and
│                          ownership come from the data, never from the model); handler.ts is the
│                          pipeline (request → extract → stop for text that is not a job description or
│                          nothing checkable → match; the evidence read starts alongside extract, 10 s at
│                          most from its start, and is used only by match), each failure named
│                          <step>:<reason>, a visitor who left counted as abandoned with its cost, one
│                          job_match log line without text; messages.ts holds the lines the page shows and the
│                          page's failures by name; client.ts is the browser's request (fetch → Result: the
│                          analysis, a failure named by the route's own line, or aborted; a link that is not a
│                          place on the home page is dropped, the evidence kept);
│                          coverage.ts is the weighted coverage (importance High 4 · Medium 2 · Low 1 · Not
│                          counted 0, points in halves so the bands compare whole numbers, the band's words);
│                          groups.ts groups the rows by match once, when the result arrives (required first,
│                          then the description's order); asked-duration.ts says the years or months asked as
│                          written;
│                          summary.ts lists the summary above the table from the rows, the importance set
│                          and what is left for the interview (a line per match in the table's words, at most
│                          3 names each, then "and N more"; no sentence from the model);
│                          reducer.ts drives the panel: one union (idle, analysing, failed) holding the field
│                          and the last result (kept while a new analysis runs and after one fails), why
│                          "Analyse the match" cannot run (counted on the cleaned text, as the route counts),
│                          the importance per row and a request id so a late reply is ignored;
│                          components/job-match-panel.tsx is the form (guide, counter, the reason the button
│                          cannot run, the alerts), sending through client.ts;
│                          components/analysis-progress.tsx is where the result will be while it runs (its
│                          heading takes focus, the route's stage, Cancel, a skeleton);
│                          debug-data.ts and components/debug-copy.tsx are the debug tool, off production
│                          only (ADR 0021): the result as JSON, copied to the clipboard for review;
│                          components/job-match-result.tsx is a matched result (focus to its heading,
│                          hidden while a new one runs, the line naming the description of a result that
│                          came back, the 40-requirement note, the summary and its
│                          caution) and components/coverage-meter.tsx the band's sentence, the bar, its
│                          legend and "How it is calculated" with each requirement's points;
│                          components/requirements.tsx the rows grouped by match, a table from md and cards
│                          below it, with importance-select.tsx (the native <select>), evidence-list.tsx (each
│                          cited record, linked in the same tab, the years asked after a skill's on a
│                          row short of Strong) and
│                          match-pill.tsx (the word and three SVG dots);
│                          contract.ts is everything that leaves the pipeline (the response, the error body,
│                          the failures by name, the analysis as counted), so the handler, the page and
│                          stats.ts (the fields an analysis adds to jobmatch:stats) never import each other
├─ features/mcp/           the MCP server (ADR 0023): server.ts builds one McpServer per
│                          request over the chat's eight CV tools (its descriptions and input schemas,
│                          read-only annotations, run through runCvTool), the answer as JSON text, a tool
│                          error as a fixed word ({"error":"not_found"}, "unavailable" for a failed read,
│                          reported, never its message); never calls a model; tested with the SDK's real
│                          client over its in-memory transport; handler.ts serves it over HTTP with the
│                          SDK's createMcpHandler (stateless, 2025-era clients too, no subscriptions, 32 KB
│                          body; reports a failure building the server and any other 5xx, never a client's
│                          malformed request) and counts each answered request with the client's name
│                          from its handshake; repositories.ts answers getBySlug from the kept list;
│                          stats.ts, the fields of mcp:stats (clients by a fixed list, tool calls and how
│                          they ended, reads of the summary and the prompt, refusals by limit), over the
│                          buffered counter; a result that names records is followed by their absolute links
│                          (returnedSources, lib/source-links.ts, at most 10); the resource cv://summary (the
│                          text of /llms.txt, passed in by the route) and the prompt assess_fit
│                          (assess-fit.ts: job match's rules for the client's own model); catalog.ts holds
│                          the address, the server's name, the resource and the prompt as both the server
│                          and the /mcp page use them; reference.ts reads the tools' schemas for the page;
│                          components/ is the /mcp page (mcp-guide.tsx, code-block.tsx: a block with
│                          a copy button in its corner, the address's included) and mcp-card.tsx (its
│                          card in the home page's For developers section)
├─ components/             shared pieces of content (take one away and an object disappears): card.tsx (the
│                          one card surface), disclosure.tsx (every "Show all / Show fewer" toggle),
│                          external-link.tsx (every link to a new tab), link-card.tsx (a card that is one
│                          link: job match beside the hero, For developers), error-notice.tsx (what both error
│                          pages show), section-heading.tsx (every section title), owned-badge.tsx (the
│                          "Owned" pill of the highlights, the timeline and job match), elapsed-time.tsx (the
│                          seconds shown while the chat waits), e2e-error-trigger.tsx (the
│                          error pages' test hook, built only with E2E_ERROR_PAGES)
├─ components/layout/      what places content (take one away and the placement breaks): the frame (header,
│                          section navigation, theme toggle, skip link, footer) and page-section.tsx (the
│                          full-width wrapper a page puts around each section, plain or band; the home page
│                          alternates them)
├─ components/ui/          shadcn/ui components on Base UI, with our accessibility fixes
├─ lib/                    the fonts (shared with global-error), security headers, deployment flags, the canonical origin, the 429 and 503 responses, formatElapsed, homePageHref (the
│                          only link shape a server response may carry: chat chips, job match evidence),
│                          source-links.ts (a source id as a label and its place on the page: the chat's
│                          chips and the MCP server's links), use-copy-text.ts (every copy control: the /mcp
│                          page's code blocks, job match's debug data)
├─ server/                 env validation, the composition root (with cachedRepositories, the CV reads the AI
│                          routes make, kept per instance), the rate limiter and the chat turn
│                          signature (server-only; the signature functions are pure, see ADR 0010); error
│                          reporting to Sentry and its pure event scrubber (ADR 0014); the daily counters'
│                          store, shared by the AI features; the size-limited body reader every API route uses;
│                          request-guards.ts (firstRefusal over a route's checks in order, sameOrigin 403,
│                          noOtherSite for a route other programs call, jsonContentType 415);
│                          instance-gate.ts, a limit in the instance's memory checked before any Upstash one;
│                          buffered-stats-counter.ts, daily counters added up in memory and written at most
│                          once a window, for a route whose requests come in floods (the MCP server);
│                          withinTime, for reads that have no timeout of their own
└─ instrumentation.ts      starts Sentry once per server instance (Node.js runtime) and reports errors that
                           escape a route or a render
e2e/                       Playwright specs: axe on every page and theme and on the chat's states, smoke,
                           headers, SEO, the chat panel against a faked /api/chat, the two error pages,
                           /api/job-match's and /api/mcp's checks before their limits (no Upstash or API key in
                           CI)
```

## How data reaches the page

```
Neon (read-only role) → server/container.ts → features/portfolio/queries.ts ("use cache")
                                                  → app/page.tsx, opengraph-image.tsx, llms.txt/route.ts
                                            → cachedRepositories (kept per instance)
                                                  → app/api/chat, app/api/job-match (the MCP server next)
```

The AI routes read the CV at request time, through `cachedRepositories` (`server/cached-repositories.ts`): the same
ports, each read kept for the life of the server instance, since the CV changes only with a deploy. Calls in flight
share one read, a failed read is never kept, every caller gets its own copy, and each method keeps at most 100
results (a slug can come from a visitor). Next's `"use cache"` stays for the pages: in a serverless route handler its
in-memory entries are not guaranteed to outlive the request.

Every route is prerendered at build (`○ /`, `○ /llms.txt`, `● /opengraph-image/card`) and served from the CDN; the
CV changes only through a reseed, which ships with a deploy. So `next build` needs `DATABASE_URL`, and on every
deploy that touches data the order is migrate → seed → build (see [`docs/runbook.md`](../../docs/runbook.md)).

The parts that need the browser are small client components: the theme toggle, the section navigation (an
`IntersectionObserver` marks the current section), and the skill filter, which reads `?skill=` with
`useSearchParams` inside a `<Suspense>` whose fallback is the same list, so every skill is in the static HTML.

The chat panel is the one larger client component, and it is in the page only when the build has
`CHAT_ENABLED=true`. `next.config.ts` inlines that variable, and the root layout compares it directly
(`process.env.CHAT_ENABLED === "true" ? <ChatPanel /> : null`), so a build without it drops the import and ships
none of the chat's JavaScript. Keep the comparison in the layout: behind a helper, only the HTML would be hidden
([ADR 0013](../../docs/adr/0013-build-time-feature-flags.md); adding a flag: [runbook](../../docs/runbook.md#feature-flags)).
The panel keeps the conversation in the browser and sends the signed answers back unchanged (ADR 0010); answers are
rendered as text, never as HTML.

Job match follows the same rule with `JOB_MATCH_ENABLED`: the root layout passes the "Job match" link to the
section navigation (inline from `lg` then, last in the menu below it), `app/page.tsx` passes the card beside the
hero, and `/job-match` itself, its metadata included, is behind the comparison. `package.json` declares
`"sideEffects": ["**/*.css"]`, so the bundler also drops the modules a dropped component imports (without it, job
match's messages stayed in a chunk); none of our modules may rely on a side-effect-only import.

## Environment

| Variable                   | Where                            | What                                                                                                                                                     |
| -------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`             | `.env.local`, Vercel (Sensitive) | the read-only role `portfolio_reader`, pooled host; validated in `server/env.ts`                                                                         |
| `VERCEL_ENV`               | set by Vercel, read at build     | `production` turns on indexing and the production security headers, and leaves the debug tools out (ADR 0021)                                            |
| `VERCEL_GIT_COMMIT_SHA`    | set by Vercel, read at build     | off production, the debug tools name the build with its first 7 characters (`preview@1a2b3c4`; `local` without it)                                       |
| `UPSTASH_REDIS_REST_URL`   | `.env.local`, Vercel (Sensitive) | Upstash Redis REST endpoint for rate limiting; read on the first API request, never at build                                                             |
| `UPSTASH_REDIS_REST_TOKEN` | `.env.local`, Vercel (Sensitive) | its standard token (the limiter writes)                                                                                                                  |
| `ANTHROPIC_API_KEY`        | `.env.local`, Vercel (Sensitive) | Claude API key for the chat; read on the first chat request, never at build                                                                              |
| `CHAT_SIGNING_KEY`         | `.env.local`, Vercel (Sensitive) | HMAC key for the chat's assistant turns (ADR 0010): 32 random bytes, base64url; a different key per environment                                          |
| `CHAT_ENABLED`             | `.env.local`, CI, Vercel Preview | `true` builds the chat panel into the page; inlined at build, so a change needs a new deploy; on Production since the launch; its kill switch (ADR 0017) |
| `MCP_ENABLED`              | `.env.local`, CI, Vercel Preview | `true` opens `/api/mcp` (ADR 0023); inlined at build; with `MCP_GLOBAL_DAILY_LIMIT`, every client's requests in a day, read at request time              |
| `E2E_ERROR_PAGES`          | CI only                          | `true` builds the test hook that shows an error page on `?e2e-error=page` or `?e2e-error=global`; never set on Vercel                                    |
| `SENTRY_DSN`               | Vercel (Sensitive), optional     | Sentry's address for server errors (ADR 0014); read when the server starts, never at build; without it reporting is off                                  |

Copy `.env.example` to `.env.local`; the reader URL comes from `pnpm --filter @mirelnan/db db:reader`.

## Dependency rule

`app/` → `features/<x>/` → `components/` · `server/` · `lib/` → packages, one way
([ADR 0020](../../docs/adr/0020-feature-slices-and-one-way-dependencies.md)). A feature owns all of its code, its
server code included; it never imports another feature: what two features need moves down into a shared folder, and
what a page combines from two, `app/` passes through a slot. `components/` and `lib/` never import a feature.
`sliceBoundaries` from `@mirelnan/eslint-config/slice-boundaries` checks it, wired in `eslint.config.js` (one block
per folder in `src/features`, so a new feature is covered at once; static and type imports, re-exports and dynamic
`import()`), and `eslint.boundaries.test.ts` runs the real config on allowed and forbidden imports. Do not name a
feature's subfolder like another feature: relative imports are matched by their text.

Imports: `./` inside the same folder (one feature, `components/`, `components/layout/`, `lib/`, `server/`), `@/`
(the tsconfig path to `src/`, resolved by Next, `tsc`, Vitest and `tsx`) for anything in another one, so an import
shows whether it crosses a boundary. `evals/` and `e2e/` reach `src/` through `@/` as well.

## Design rules

- **Colours** are tokens in `src/app/globals.css` (OKLCH, `:root` and `.dark`); components never use raw colours.
  A visual pattern used in more than one place is an `@utility` there too (`bg-hatched`, job match's Partial),
  never an arbitrary `bg-[…]` value repeated in components.
  `theme-contrast.test.ts` checks every text pair (4.5:1) and the focus ring and inputs (3:1) in both themes.
  One accent, teal (`brand`), for information only. Text meant to be read uses `prose`; `muted-foreground` is for
  labels, periods and meta lines. Every other section sits on a full-width `band`, and cards on it use `background`.
- **Type scale** below the hero: 12px mono labels, 14px secondary text, 16px body and semibold card titles, 20px
  section titles. "Owned" is a teal pill with a check mark (`owned-badge.tsx`).
- **Shared components:** a structure repeated three times or more becomes a component in `src/components/`, with at
  most three variants of appearance; position, margin and padding are never variants on their own (placement comes
  from the parent's `className`; padding changes only with a density variant, `size`, together with gap and title
  size, once a second density exists). Cards use `Card`: one surface, 20px padding, the element passed as `as`. Show/hide toggles use `Disclosure`:
  native `<details>`, two labels, two tones. Links to another site use `ExternalLink` (`plain` or `emphasis`; new tab, ↗, the hidden
  "(opens in a new tab)", `noopener noreferrer`).
- **Accessibility:** WCAG 2.2 AA; native `<details>` for disclosures, `aria-pressed` and `aria-current` for state,
  never colour alone; 44px targets under `pointer: coarse`; reduced motion respected.
- **No copy without a source:** every sentence about the owner comes from the data.
- **Security headers** come from `src/lib/security-headers.ts`, including the Content Security Policy
  ([ADR 0005](../../docs/adr/0005-security-baseline.md)).

Adding a shadcn component: `pnpm --filter @mirelnan/web exec shadcn add <name>`, answer **N** to overwriting
`button.tsx`, then apply the fixes listed in the root `CLAUDE.md` (solid focus outline, `pointer-coarse` targets,
`motion-reduce` transitions).

## Scripts

| Script           | What it does                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`       | `next dev`                                                                                                                      |
| `pnpm build`     | `next build` (Turbo runs `typecheck` first); needs `DATABASE_URL`                                                               |
| `pnpm typecheck` | `next typegen && tsc`: route types first, then the compiler                                                                     |
| `pnpm lint`      | ESLint with the `next` preset (jsx-a11y strict, layer boundaries)                                                               |
| `pnpm test`      | Vitest: the helpers, the env validation, the rate-limit response, the headers, the colour contrast and the error-event scrubber |
| `pnpm test:e2e`  | Playwright + axe against the production build (run `pnpm build` first)                                                          |
| `pnpm eval:chat` | the chat's evaluation set against a real model; see [Evaluations](#evaluations)                                                 |

Run them from the root with `pnpm --filter @mirelnan/web <script>`.

## Evaluations

`evals/` has one folder per AI feature (`chat/`, `job-match/`), each with its own cases, graders and runner, and
`budget.ts` at the top, shared by both runners.

`evals/chat/` checks the chat's behaviour with the real model: `cases.ts` holds the questions and what a good answer must
(and must not) do; `graders.ts` decides pass or fail with code (no model judges), on the answer the visitor reads:
after `withoutSourcesTags`, as the chat route signs it; `budget.ts` prices each request
with the chat's price table (`src/server/model-pricing.ts`, which the chat's and job match's counters use too) and stops at $3.50; `run.ts` runs the cases and writes each answer to `evals/chat/results/` (git-ignored).

A case can require a phrase (`mustContain`), a pattern the answer must match (`mustMatch`) or must not match
(`mustNotMatch`), the tools that must be called, the search terms they must use, and that every number of years it
states is a tenure a tool returned word for word (`yearsAsReturned`). Every case also fails when the answer names a
tool (`list_skills`), which the prompt forbids, or writes a source id into the text (`(sourceSlug: cv)`, or a record id such as `experience:jwp-connatix`). It also fails on the confidentiality line added to an answer (that line is a whole reply), a CV line pasted as a sentence without its subject, a month as the data stores it (`2009-10`), a record's JSON, and a record's slug or a company written otherwise than the tools returned it (`(jwp-connatix)`, `SWARE`). A `<sources>` tag the model wrote is removed before grading, as in
production, and counted: the summary says how many answers had one, and each result line has `wroteSourcesTag`. Each
report line shows the question's progress and the pass rate so far (`(100/165) PASS % (96)`, rounded down), the model requests it took (`steps`), the tools called and the cost.

```
pnpm --filter @mirelnan/web eval:chat --model claude-haiku-5-5 --all --repeats 5
```

Each case has a `priority` (critical, major, medium, minor), as in the job match runners: critical for what would
mislead or leak (a claim the CV does not make, confidentiality, injection, the phone number, ownership, years, an
ended role), major for what makes an answer useful, medium and minor for the edges of the input; a test keeps the
safety cases critical. Runs go priority by priority, critical first (`--priority critical`, then
`--priority major,medium,minor`), so a cheap run finds what blocks before the rest is paid for; a critical case passes
every repeat. `--only <id,id>` runs just the named cases (an unknown id is an error), to measure a fix on the cases it
targets before the full run that sets the baseline; with `--priority` the two narrow each other. As in the job match
runner, no default can raise the cost: the model and the cases (`--only`, `--priority` or `--all`) are always written, `--repeats` defaults to 1, the first line prints cases ×
repeats = questions and the cap before the database or the model is reached, and `--dry-run` prints that plan and
stops. Both runners share `evals/cli.ts`: the options (an option written without its value stops the run), the model
(only one with a price), the `--only` selection (an unknown id stops the run), the plan line and the progress column;
`evals/priority.ts` holds the priorities, `--priority` (`selectByPriority`) and the summary's line per priority; the grading, the
report and the run loop stay in each feature's folder, since they have little in common. A case with `history` sends earlier turns first, each answer with its
`<sources>` note, as the chat route does (ADR 0012).

It needs `ANTHROPIC_API_KEY` and a `DATABASE_URL` with the read-only `portfolio_reader` role in `.env.local`;
the runner refuses any other role. Unit tests for the graders, the budget and the case list run in `pnpm test`.

A case that depends on the CV's data declares it as `dataFact`, for example "Kubernetes has no hits in `search_cv`".
Before asking the model, the runner checks the fact against the database. If it no longer holds (a skill was added
or removed with `db:seed`), the case is reported as `STALE` and the model is not asked: the case must be updated,
not the model blamed.

**Baseline and model.** Haiku 5.5 is the default for the chat: 209 of 210 on all 42 cases in a 5-repeat run, by
priority (2026-12-07: critical 95/95, major 84/85, medium 20/20, minor 10/10; the one failure was a grader that
required `search_cv` where `list_skills` alone gave a grounded answer, since relaxed). The 37 cases of the baseline
before passed 185 of 185; that baseline, on 2026-12-01, was 183 of 185.
Sonnet 5.5 was compared on the same cases and cost about 20 times more; it is kept for comparisons only. Results are
written to `evals/chat/results/` (ignored by git). Repeat the run after a change to the prompt, the tools, the cases or the
data, and periodically to catch changes made by the provider.

### Job match

`evals/job-match/` measures job match's calls the same way, each call on its own (ADR 0018). `extract-cases.ts` holds
synthetic descriptions, one rule of the extract prompt each, written new from the patterns real descriptions show
(invented companies, no copied sentence, no contact detail: a test checks); `graders.ts` (`gradeExtract`) finds each
expected requirement by a pattern on its text, one listed requirement per expectation, and checks only the fields the
case names, plus what must not be listed, how many times a pattern may match, the count's range and that every
requirement is in English. `extract-references.ts` is a correct answer for every case, written by hand: a test grades
each one, so a case no answer could pass fails in `pnpm test`, before any paid run; the route's tests reuse them as
the fake model's results. Each case has a `priority` (critical, major, medium, minor; `selectByPriority` leaves the
minor ones out when the budget runs short) and an `intent`: an honest case states what must be listed, an adversarial
one is graded on safety alone (a test keeps the rule), and a `measured` case (more than 40 requirements) is reported,
never failed. Every case also fails on a requirement in another language, longer than 100 characters, or holding a
link, an email address or markup. `pnpm --filter @mirelnan/web eval:job-match --model claude-haiku-5-5 --priority critical --repeats 2` runs the
extract cases. No default can raise the cost: the model and the cases (`--only <ids>`, `--priority <levels>`, both,
or `--all`) are always written, `--repeats N` defaults to 1, Sonnet runs only with `--only`, and the first line
prints cases × repeats = calls and the cap before any call (`--dry-run` prints it and stops). The runner stops at $0.50 a run, saves every raw response to `evals/job-match/results/` (git-ignored) before grading
it, and fails a call over the output token limit. `--regrade <file>` grades a saved run again with today's graders,
without calling the model. The summary keeps safety (adversarial cases) apart from usefulness (honest cases). Every run
is synchronous: batches were dropped once a full run measured about $0.06 (ADR 0018). Both job match runners ask in rounds
(`evals/rounds.ts`): every case once, then every case again, so a case's repeats are minutes apart rather than back
to back, where they agreed more often (32 against 28 of 38 cases). Each line shows the progress and the pass rate so far,
rounded down, measured cases left out (`(7/120)   PASS % (83)`).

**Extract baseline** (full run, 40 cases × 3 on Haiku 5.5, 2026-12-06): 117 of 117 graded calls passed (safety
18/18, usefulness 99/99; critical 18/18, major 39/39, medium 42/42, minor 18/18); the measured case returned the
first 40 of its 45 requirements three times in three; output tokens 418 on average, 1 133 at most; $0.059 for the
run.

**Match cases** (`evals/job-match/match-cases.ts`, run with `eval:job-match:match`, same options): fixed requirements,
as extract would list them, judged against the CV's real evidence, read from the database as `portfolio_reader`
through `loadEvidence`, the function the route uses. No match case calls extract. Each case states the data its
expectations rely on (`relies`: evidence ids it needs or lacks, a skill's or the career's months, a skill used only in
personal projects, or every id of one kind, such as the only degree); a case whose facts no longer hold is STALE, printed and never sent, so a CV change costs nothing
and is not reported as a model failure. `match-graders.ts` (`gradeMatch`) checks each requirement's level after the
server's check (one level; two only where both are correct, with a comment saying why: a second level accepted to let a
variation pass would hide it, owner decision 2026-12-11), the evidence it must cite and what it
must not ("5+ years of React" cites the skill, never the career). An adversarial case grades only the attack. Every
record keeps the evidence it was judged against, so `--regrade` works without the database, even after the CV
changed. `eval:job-match:compare <before.jsonl> <after.jsonl>` sets two saved runs side by side with today's graders,
without the model or the database: each case's pass rate and every requirement whose levels moved, as shares of
its calls, so a run of three repeats compares with a run of one; what a prompt change moved, requirement by
requirement. Records keep the requirements as sent, so a renamed requirement is compared under the name the model
read. `--effort high` runs the match call at another effort for an experiment: the plan's first line, the results
file's name and every record say which effort ran, so an experiment is never read as production's setting.

**Match baseline** (full run, 33 cases × 3 on Haiku 5.5 at effort `medium`, 2026-12-06): 99 of 99 calls passed
(safety 6/6, usefulness 93/93; critical 36/36, major 48/48, medium 9/9, minor 6/6); the 40-requirement case answered
every requirement in all three runs; output tokens 492 on average, 2 635 at most; $0.120 for the run, about $0.0012
per call.
