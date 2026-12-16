# Runbook

How to operate the site: deploying, changing data, rotating credentials and recovering from a bad release. What
to watch on the live site, and how, is in [`monitoring.md`](monitoring.md).
It assumes the setup described in the README: Vercel for hosting, Neon for Postgres, Upstash for Redis (rate
limiting), GitHub for code and CI.

## Platforms

Every service the site depends on. Secrets are never written here, only the names of the variables they become.

| Platform                     | Used for                                                                                                                                                                                                                               | Secrets → where they go                                                                                                     |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| GitHub                       | repository, CI, Dependabot, secret scanning                                                                                                                                                                                            | `PRIVATE_TERMS` (Actions and Dependabot secrets): the excluded-topics patterns CI checks the data against                   |
| Vercel                       | hosting, previews, Web Analytics                                                                                                                                                                                                       | none (holds the variables below)                                                                                            |
| Neon                         | Postgres: the CV data                                                                                                                                                                                                                  | owner URL → `packages/db/.env.local` (`DATABASE_ADMIN_URL`); reader URL → `apps/web/.env.local` and Vercel (`DATABASE_URL`) |
| Upstash                      | Redis (database `portfolio-redis`): the rate-limit counters, and the daily counters (`chat:stats:<env>:<day>`, `jobmatch:stats:<env>:<day>`, `mcp:stats:<env>:<day>`, 90-day expiry), shared by the chat, job match and the MCP server | REST URL and token → `apps/web/.env.local` and Vercel (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`)                |
| Anthropic                    | Claude API: the chat and job match                                                                                                                                                                                                     | API key → `apps/web/.env.local` and Vercel (`ANTHROPIC_API_KEY`); spend limit set in the console                            |
| Registrar                    | the domain `mirelnan.dev` and its DNS                                                                                                                                                                                                  | none                                                                                                                        |
| Google Search Console / Bing | indexing (Bing imported from Search Console)                                                                                                                                                                                           | none; verified by a DNS `TXT` record that must stay                                                                         |
| Sentry (ADR 0014)            | server error alerts (EU region, free plan)                                                                                                                                                                                             | project DSN → Vercel (`SENTRY_DSN`, Production and Preview); optional locally, never in CI                                  |

Vercel variables are **Sensitive**, for Production **and** Preview. No store is connected through a Vercel
integration: each variable is set by hand.

## Deploying a change

Every change reaches production through a pull request:

```bash
git switch main && git pull
git switch -c feat/<what>      # or fix/<what>
# … commit, push: each push runs CI and builds a protected Vercel preview
```

1. Open a pull request into `main`.
2. Check the preview (it needs a Vercel login) and wait for the required checks: `Lint, typecheck, test, build`
   and `Vercel`.
3. **Squash and merge.** The merge deploys to production in about a minute. Nothing can be pushed to `main`
   directly (a ruleset protects it).

The build log ends "finished with warnings": Turborepo lists the Vercel variables missing from `turbo.json`. That is
expected for the variables read only at request time (Upstash, Anthropic, the signing key, Sentry, the global daily
limits), and for every variable under `typecheck`; the functions read them from Vercel when they run. A variable the
build itself reads (the database URL, a feature flag) must be in `turbo.json` `build.env`, or the build runs without
it.

## Changing the database

Order on every deploy that touches data: **migrate → seed → build**, because the page is prerendered from the
database at build time.

- **New content** (a skill, an experience, a product): follow [`packages/cv-data/README.md`](../packages/cv-data/README.md),
  then run `pnpm --filter @mirelnan/db db:seed` against Neon **before** merging. The new data appears on the site
  with the next production build.
- **A schema change:** generate the migration (`pnpm --filter @mirelnan/db db:generate --name <name>`), review the
  SQL, run `db:migrate` then `db:seed` against Neon, then merge. A new `NOT NULL` column on a table with rows needs
  two migrations (add it with a default, then drop the default), as described in `CLAUDE.md` (Conventions).
- Migrations only move forward and are additive whenever possible, so the code already in production keeps
  working while the next build runs.

## Rotating the read-only database password

The app connects as the read-only role `portfolio_reader`.

1. `pnpm --filter @mirelnan/db db:reader` — sets a new password and writes the new URL to
   `packages/db/.env.reader.local` (git-ignored). The old password stops working immediately.
2. Turn the URL into the pooled host (insert `-pooler` after the endpoint id) and put it in
   `apps/web/.env.local`.
3. In Vercel, replace `DATABASE_URL` (a **Sensitive** variable, for Production **and** Preview), then redeploy
   production.
4. Delete `packages/db/.env.reader.local`.

The live site keeps working meanwhile: it is static, so only new builds need the new URL.

## Rotating the Upstash token

1. Upstash console → the database → reset its credentials. The old token stops working immediately.
2. Copy the new REST URL and token (the standard token, not the read-only one) into `apps/web/.env.local`.
3. In Vercel, replace `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (**Sensitive**, Production **and**
   Preview), then redeploy production.

Unlike the database password, this affects the live site: the API routes read the token at request time, so
between steps 1 and 3 they answer 500. The pages are static and keep working.

## Rotating the Anthropic API key

Two workspaces in the Anthropic Console, each with its own monthly spend limit, so tests can never use up the live
site's budget; the Default workspace (course work, never used by the site) has one too, and the organization's limit
covers the three. The amounts are kept out of the repository, because a public figure would tell an attacker how much
spending takes the chat offline: they are in the owner's password manager, next to the keys. Each workspace holds one
key; the chat and job match share it.

| Workspace              | Key                    | Used by                           |
| ---------------------- | ---------------------- | --------------------------------- |
| `portfolio-production` | `portfolio-production` | Vercel Production                 |
| `portfolio-dev`        | `portfolio-dev`        | Vercel Preview, local runs, evals |

1. Console → the workspace → API keys → Create key, with the workspace as its Scope. Expiry: one year for production,
   rotated with the other yearly tasks (an expired key takes the chat down without warning), 3 months for dev; note
   both dates in the password manager.
2. Put the dev key in `apps/web/.env.local`. In Vercel, delete and re-add `ANTHROPIC_API_KEY` (**Sensitive**): the
   production key for Production, the dev key for Preview. Redeploy production.
3. Delete the old key in the Console once the new deployment answers.

When a workspace reaches its limit, the API refuses requests and the chat shows its generic "unavailable" line until
the next month or a higher limit: it fails closed, never at a cost.

## Rotating the chat signing key

1. Generate a key without printing it (once per environment: Production, Preview and local get different keys):

   ```bash
   node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))" > /tmp/key && chmod 600 /tmp/key
   ```

2. Local: put it in `apps/web/.env.local` as `CHAT_SIGNING_KEY`. Vercel: delete and re-add `CHAT_SIGNING_KEY`
   (**Sensitive**), one value for Production and another for Preview, then redeploy production. Delete `/tmp/key`.

Every open conversation loses its history: the old signatures no longer verify, so the server drops those turns and
the visitor starts again. Nothing is stored, so nothing else needs cleaning up. Rotate at once if the key may have
leaked.

## Feature flags

A feature that is not launched is hidden by a build-time flag, `<FEATURE>_ENABLED`, on only when it is exactly
`true` ([ADR 0013](adr/0013-build-time-feature-flags.md)). It is read at build, not at request: the page is
prerendered, so a change takes effect with the next deploy.

**Adding a flag** (in the feature's pull request):

1. `apps/web/next.config.ts` → `env`: `<FEATURE>_ENABLED: process.env.<FEATURE>_ENABLED ?? ""`.
2. In the module that imports the feature, compare inline: `process.env.<FEATURE>_ENABLED === "true" ? … : null`,
   with a comment saying why it is not a helper. A ternary, never `&&`: a `&&` left the floating chat button in the
   bundle of a false build.
3. Declare it in `turbo.json` `build.env`, in the CI job's `env` in `ci.yml` (`"true"`, so the e2e tests reach it)
   and in `apps/web/.env.example` (empty).
4. On Vercel, add it for **Preview** only, as a plain variable (it is not a secret).
5. Build with the flag off and search for a text unique to the feature: it must be in neither
   `apps/web/.next/server/app/index.html` nor `apps/web/.next/static`.

**Launching:** add the variable for **Production** and redeploy production. **Hiding it again** (an incident): remove
the Production variable and redeploy. **Once the feature stays:** remove the flag, its comparison and its
declarations in a pull request, unless a decision keeps it as a kill switch (the chat's does, ADR 0017).

### The chat (`CHAT_ENABLED`)

The "Ask about me" panel is built only when `CHAT_ENABLED` is exactly `true`.

- **Where it is set:** on Vercel, `CHAT_ENABLED` = `true` for **Production** and **Preview** (Production since the
  launch, 2026-12-01). It is not a secret, so it can be a plain variable. CI sets it in `ci.yml`, so the e2e and axe
  tests can open the panel against a faked `/api/chat`.
- **To turn the chat off** (an incident, a model problem, a cost spike), the flag is its kill switch
  ([ADR 0017](adr/0017-ai-feature-flags-as-kill-switches.md)): in Vercel → Settings → Environment Variables, set
  `CHAT_ENABLED` for **Production** to empty (or delete it), then redeploy production (the value is
  inlined at build, and `turbo.json` hashes it, so the build is not reused from the cache). The panel leaves the page and `/api/chat` answers `404` before the rate limits and the
  model. Check: `curl -s -o /dev/null -w "%{http_code}" -X POST https://mirelnan.dev/api/chat` prints `404`. To
  stop the spending at once, before the redeploy is live, revoke the production key in the Anthropic Console (the
  chat then says it is unavailable) and create a new one afterwards (see "Rotating the Anthropic API key").
- **To turn it back on:** set it to `true` again and redeploy.
- Locally: `CHAT_ENABLED=true` in `apps/web/.env.local`, or on the command line
  (`CHAT_ENABLED=true pnpm --filter @mirelnan/web build`, or `dev`), shows the panel. A variable set on the command
  line wins over `.env.local`, so `CHAT_ENABLED=false pnpm --filter @mirelnan/web build` builds the page as
  production sees it with the chat turned off.
- **Check that the chat is really out:** after that `false` build, `grep -rl "Your question" apps/web/.next/static`
  finds nothing. The HTML hiding the button is not enough: the panel's JavaScript must not be in the page either.

### Job match (`JOB_MATCH_ENABLED`)

`/api/job-match` answers only when `JOB_MATCH_ENABLED` is exactly `true`; off, it answers `404` before any other
check. The page `/job-match` (linked from the header and from a card beside the hero) is behind the same flag, so
turning it off takes the links, the page and the route away together.

- **Where it is set:** CI sets it in `ci.yml`. On Vercel, `JOB_MATCH_ENABLED` = `true` (plain) for **Preview** and
  **Production**, and `JOB_MATCH_GLOBAL_DAILY_LIMIT` for both: a whole number, every
  visitor's analyses together in a day, counted per environment. It is not a secret, but the number stays out of the
  repository (it says how many analyses take the feature offline); keep it in the password manager with the spend
  limits. Missing or invalid, job match is closed: a generic `503` before any limit, reported to Sentry once per
  instance.
- **Launching** (done once, before the merge that marks it live): both variables for **Production**; the merge's
  deploy picks them up. Then run one check analysis on the live site (see [monitoring](monitoring.md#how-often)).
  **To turn it off:** set `JOB_MATCH_ENABLED` for Production to empty, then redeploy; then
  `curl -s -o /dev/null -w "%{http_code}" -X POST https://mirelnan.dev/api/job-match` prints `404`. To stop spending
  at once, revoke the production key as for the chat (they share it).
- **The chat's daily limit for every visitor together** ([ADR 0022](adr/0022-a-daily-limit-for-every-chat-visitor.md)):
  `CHAT_GLOBAL_DAILY_LIMIT` for **Preview** and **Production**, set before the deploy that ships it (without it the
  chat answers a generic `503`, reported to Sentry once per instance). Same rule as job match's: digits only, from 1,
  plain, the number kept in the password manager. Raise it the same way.
- **Raising everyone's daily limit:** change `JOB_MATCH_GLOBAL_DAILY_LIMIT` and redeploy; the counter itself
  (`ratelimit:job-match-global:<env>`) is a sliding window of 24 hours and needs no reset.

### The MCP server (`MCP_ENABLED`)

`/api/mcp` answers only when `MCP_ENABLED` is exactly `true`; off, it answers `404` before any other check
([ADR 0023](adr/0023-mcp-server-as-a-route-in-the-web-app.md)). It calls no model, so it spends no money; what it uses
is the Upstash database and the Neon compute it shares with the site.

- **Where it is set:** CI sets `MCP_ENABLED` in `ci.yml` (its refusals are tested on the build). On Vercel,
  `MCP_ENABLED` = `true` (plain) and `MCP_GLOBAL_DAILY_LIMIT` for **Preview** and **Production** (Production set
  before the launch's merge, 2026-12-15, since the merge deploys). Same rule as the other daily limits: digits only, from 1, plain, the number kept
  in the password manager. Missing or invalid, the server is closed: a generic `503` before any limit, reported to
  Sentry once per instance.
- **The Upstash budget:** a request that reaches the limits costs about one Upstash command per limit it is checked
  against (three at most); once everyone's limit is used up, the limiter remembers it in memory and the rest of the
  day costs nothing. So the MCP server's day is bounded by about three commands × `MCP_GLOBAL_DAILY_LIMIT`, plus its
  counters (`mcp:stats:<env>:<day>`): each instance writes them at most every 20 seconds and 120 times a day, a few
  commands per write, however many requests it counted. Choose the limit so that this stays a small share of the plan's daily commands (the
  Upstash console shows the quota and the use), the chat's and job match's share left untouched.
- **To turn it off:** set `MCP_ENABLED` for Production to empty, then redeploy; then
  `curl -s -o /dev/null -w "%{http_code}" -X POST https://mirelnan.dev/api/mcp` prints `404`.
- **To try it locally:** `MCP_ENABLED=true` and `MCP_GLOBAL_DAILY_LIMIT` in `apps/web/.env.local`, then `pnpm dev`,
  and add the URL to a client. In Claude Code:

  ```sh
  claude mcp add --transport http cv http://localhost:3000/api/mcp
  ```

**Debug tools** are not flags: they are built into every build except production's, decided from `VERCEL_ENV`, with
nothing to set on Vercel ([ADR 0021](adr/0021-debug-tools-off-production.md)). To check a change to one, build with
`VERCEL_ENV=production` and search `.next/static` and `.next/server` for its text: it must be in neither.

## Error monitoring (Sentry)

Server errors only, no visitor data ([ADR 0014](adr/0014-error-monitoring-sentry.md)). One organization in the EU
region on the free Developer plan, **no payment method** (past the monthly quota events are dropped, never billed),
one project `portfolio-web`. Events are told apart by `environment`: `production`, `preview` (both from
`VERCEL_ENV`) and `development` (a local run with the DSN set).

**Account settings** (once): 2FA on; Security & Privacy → Data Scrubber, default scrubbers and "Prevent Storing of IP
Addresses" on, extra sensitive fields `messages`, `content`, `question`, `answer`; Generative AI features (Seer) off,
no integrations, no repositories, no auth tokens; Spike Protection on. Never buy a plan: a new organization starts a
Business trial that ends by itself.

**Alert:** one rule, "a new issue is created" (plus "resolved → unresolved"), email to the owner. Once `production`
appears under Environments (after its first event), restrict the rule's environment filter to it.

**Setting the DSN:** Project → Client Keys (DSN); the host must contain `.de.` (EU). On Vercel, add `SENTRY_DSN`
(**Sensitive**) for Production and Preview, then redeploy: it is read when a server instance starts. Locally it is
optional: set it in `apps/web/.env.local` only to test a real event, and remove it afterwards.

**Checking a change that touches reporting:** with the DSN in `.env.local` and a deliberately invalid
`ANTHROPIC_API_KEY`, `pnpm --filter @mirelnan/web build && pnpm --filter @mirelnan/web start`, ask one question in the
chat, then open the issue in Sentry: it shows the exception, `feature: chat` and `environment: development`, and
nowhere the question, an IP address, headers or cookies. `grep -rli sentry apps/web/.next/static` finds nothing.

**Rotating the DSN** (if it is abused): Client Keys → create a new key, replace `SENTRY_DSN` on Vercel, redeploy
production, then disable the old key.

**Turning it off:** remove `SENTRY_DSN` from Vercel and redeploy; the app runs unchanged without it.

## Reading the chat's counters

Moved to [`monitoring.md`](monitoring.md#the-chats-daily-counters), with the log line, the signals to watch and how a
finding becomes a change.

## Rolling back

- **Bad release:** Vercel → Deployments → the last good production deployment → **Instant Rollback**. Then fix
  forward with a pull request.
- **Bad data:** the data is rebuilt from `cv-data` by the seed, so revert the change in a pull request, seed, and
  redeploy. Neon can also restore the database to an earlier point in time.
- **A migration that failed on Neon:** it runs in a transaction, so nothing was applied. Fix the migration in a
  pull request; never edit an applied migration, add a new one.

## Dependencies

- Dependabot opens pull requests every Monday: one grouped pull request for minor and patch updates, one per major
  version. Read the changelogs, check the preview, then squash and merge.
- pnpm refuses any version younger than 7 days (`minimumReleaseAge`). A temporary exception is an exact version
  with a dated comment in `pnpm-workspace.yaml`: remove it on that date.
- TypeScript stays on 6.x until the tools that need its JavaScript API support 7 (see `.github/dependabot.yml`).

## Changing the excluded-topics patterns

The patterns live in the git-ignored `.private-terms.local` (one extended regex per line) and, for CI, in the
`PRIVATE_TERMS` secret, set twice: as an Actions secret and as a Dependabot secret (Dependabot's pull requests read
only the latter). After changing the file, from the repository root:

```sh
gh secret set PRIVATE_TERMS < .private-terms.local
gh secret set PRIVATE_TERMS --app dependabot < .private-terms.local
```

Then re-run CI on any open pull request. A missing or empty secret, or a pattern that is not a valid extended regex,
fails CI's "Check the data for excluded topics" step; a match names only the file.

## Yearly

- **`security.txt`** expires a year after it was written. A test fails 30 days before the date: set a new
  `Expires` in `apps/web/public/.well-known/security.txt`.
- **Anthropic API key:** rotate the `portfolio-production` key before it expires (see "Rotating the Anthropic API key").
- **Domain:** `mirelnan.dev` renews automatically at the registrar; the TLS certificates renew automatically on
  Vercel. Keep the DNS records (`A`, `CNAME www`, and the search console `TXT` records).
