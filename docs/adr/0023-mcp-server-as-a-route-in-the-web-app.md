# 0023. The MCP server is a route in the web app

- Status: Accepted, amended 2026-12-15 ([the route and its limits](#amendment-2026-12-15-the-route-and-its-limits),
  [the counters](#amendment-2026-12-15-the-counters),
  [the resource, the prompt and the links](#amendment-2026-12-15-the-resource-the-prompt-and-the-links),
  [the clients set out](#amendment-2026-12-15-the-clients-set-out),
  [the limits after the first fit check](#amendment-2026-12-15-the-limits-after-the-first-fit-check))
- Date: 2026-12-14
- Supersedes: [0001](0001-monorepo-layout.md), in part: the MCP server is no longer an app of its own
  (`apps/mcp-server`, stdio, bundled with tsup); the rest of 0001 stands

## Context

[ADR 0001](0001-monorepo-layout.md) planned the MCP server as a second app, `apps/mcp-server`: a Node program bundled
with tsup and run over stdio, next to the Next.js site. An empty folder was left for it.

A stdio server runs on the visitor's own machine: the client starts it as a child process. For this portfolio that
means cloning the repository, installing Node and pnpm, and giving the process a database URL. The people the MCP
server is for (recruiters and hiring managers, using Claude or another AI assistant) will not do that, and a database
URL cannot be handed out. A **remote** server, added to the client as a URL, needs nothing on their side.

A remote server needs what the site's API routes already have: the composition root with the repositories, rate
limits per IP and for everyone, daily counters, error reporting to Sentry, a build-time flag, a deploy on every merge.
A second deployable would copy all of it: a second Vercel project, its own environment variables, its own Sentry
project ([ADR 0014](0014-error-monitoring-sentry.md) expected one), its own limits.

## Decision

- **The MCP server is a route of `apps/web`, `/api/mcp`**, built as the feature slice `features/mcp/`
  ([ADR 0020](0020-feature-slices-and-one-way-dependencies.md)): the route lists its guards and wires the
  dependencies, the feature holds the server. `apps/mcp-server/` is removed; the `mcp-server` commit scope goes with
  it, and the MCP work is committed as `web`.
- **Transport: Streamable HTTP, stateless.** Every request stands alone: no session id, no stream held open between
  requests, nothing stored per client. Serverless instances share no memory, so a session would need a store, and
  read-only tools over public data need none.
- **Public, no authentication.** The data is the public CV and every tool is read-only. Abuse is bounded as on the
  other routes: rate limits per IP and a daily limit for everyone, counted per environment, the numbers only in the
  environment ([ADR 0022](0022-a-daily-limit-for-every-chat-visitor.md)). The `Origin` header is checked as the MCP
  specification requires (a browser page must not reach the server through DNS rebinding). The flag `MCP_ENABLED`
  hides it until launch ([ADR 0013](0013-build-time-feature-flags.md)).
- **The server never calls a model.** It exposes the CV tools of `@mirelnan/ai` (`runCvTool`, the same definitions
  and input schemas the chat uses) and the site's summary as a resource. Fit for a role is offered only as an MCP
  **prompt**, `assess_fit`, which the client's own model runs with these tools. Job match is not exposed: it would
  let any client spend the site's model budget. The AI cost of the MCP server is zero.
- **Same rules as the chat for what it returns:** only registered sources, no phone number, no excluded topic
  ([ADR 0006](0006-content-sources-and-projects.md)). The counters keep numbers and fixed-list values only: the
  client's name is mapped to a fixed list, and the text of a search is never stored.
- **One Sentry project**: errors from `/api/mcp` go to the web app's project, with MCP inputs and outputs left out
  as they already are.

## Alternatives considered

- **A stdio app, as 0001 planned:** the standard way to run a local server, and easy to test, but only someone who
  clones the repository can use it, and it needs database access on their machine. It may come back later as a thin
  entry over the same feature, for local development only.
- **A separate deployable for HTTP** (`apps/mcp-server` as its own Vercel project): a clean boundary, but it
  duplicates the container, the limits, the counters, the monitoring and the deploy settings for one route. 0001's
  own rule is to split a part out only when it needs its own scaling, deploy cadence or data; the MCP server needs
  none of them.
- **Sessions (stateful Streamable HTTP):** needed for server-to-client notifications and for resuming streams; the
  tools need neither, and a session store adds a dependency and a failure mode.
- **Authentication (OAuth):** protects private data; this data is public, and a login would keep away exactly the
  people the server is for. The limits already bound the cost.
- **Job match or a model call behind a tool:** the client would get an answer written by the site's model, at the
  site's cost, outside the chat's limits. The `assess_fit` prompt gives the same use for free, with the client's model.

## Consequences

- (+) Added as a URL in any client that supports remote MCP servers; nothing to install.
- (+) Reuses the composition root, the rate limits, the counters, Sentry, the flag and the deploy: one new route, no
  new infrastructure.
- (+) No model cost and no new secret.
- (+) The tools stay defined once and shared by the chat and the MCP server (ADR 0002).
- (−) MCP traffic shares the web app's function limits and database with the site; CV reads are cached to protect
  the database and the Upstash quota.
- (−) A public endpoint more to watch: its counters and limits are read with the others ([monitoring](../monitoring.md)).
- (−) A client that only speaks stdio cannot use it until the optional stdio entry exists.

## Amendment 2026-12-15: the route and its limits

**Context.** The MCP server shares the site's one Upstash database (the free plan allows one) and its Neon database
with the chat and job match. A public endpoint that any program can call must never rank above the site: a flood of
MCP requests must not use up the Upstash commands or the database time the site's own features need (owner decision,
2026-12-14).

**Decision.**

- **`Origin`:** a request without one passes (an MCP client outside a browser sends none); a request with one passes
  only from the site's own pages, otherwise `403` (`noOtherSite` in `server/request-guards.ts`). The specification's
  rule against DNS rebinding, and a page on another site cannot spend the allowance through its visitors' browsers.
- **The order of the checks**, the cheapest first: the flag (`404`), `Origin` (`403`), a JSON body (`415`), everyone's
  limit configured (`503`), then a gate in this instance's memory (60 requests a minute, every client together; no
  Upstash command), then **everyone's daily limit before the client's own** (`MCP_GLOBAL_DAILY_LIMIT`, the number only
  in the environment): once it is used up, the limiter keeps that answer in memory and the requests that follow cost
  no Upstash command. Then the client's own limits, 10 a minute and 80 a day per IP (one question to an assistant is
  3 to 7 MCP requests). Unlike the chat and job match, a burst of one client counts against everyone's allowance:
  accepted, since the MCP allowance protects the shared database, not a model budget. An Upstash timeout refuses
  (`503`).
- **Reads:** the server has its own cache of the CV reads (`cachedReads`, apart from the chat's and job match's), and a
  slug is looked up in the kept list, so a made-up slug never reaches Neon nor takes a cache entry.
- **Serving:** the SDK's `createMcpHandler`, a new server per request; clients of the 2025 revisions are served
  statelessly (most clients today); no `subscriptions/listen` (an open stream would hold a function); a body over 32 KB
  is `413` before it is parsed; GET and DELETE are `405`.
- **Errors:** a tool's failed read answers a fixed word (`unavailable`) and is reported; the SDK would send a thrown
  error's message to the client. Malformed requests are the client's mistake and are not reported.

**Consequences.**

- (+) The MCP server's Upstash commands are bounded by its daily limit, whatever the traffic; the runbook gives the
  budget.
- (+) Neon is read once per list per instance, however many requests and slugs arrive.
- (−) One client's burst can use up the day's allowance for every MCP client; the site's own features are not
  affected, which is the point.

## Amendment 2026-12-15: the counters

**Context.** The chat and job match write their daily counters once per request: each of their requests is already
bounded by strict limits and costs a model call, so a few Upstash commands more do not matter. The MCP server's
requests are cheap and can arrive in floods, most of them refused for free by the gate or by a used-up daily limit.
Written once per request, the counters would spend on Upstash exactly what the order of the checks saves; counting
refusals would make a flood cost commands again.

**Decision** (owner decision, 2026-12-15).

- **What is counted**, in `mcp:stats:<env>:<day>` (90 days, like the others): for traffic, `requests` answered by the
  server and their `response:4xx` / `response:5xx`, the client's category (`client:<category>`, from a fixed list
  matched on the name the client gives itself; the name is never stored), each tool call (`tool:<name>`) and how it
  ended (`result:<outcome>`); for security, `refused:origin` and `limited:<gate|global|minute|day|timeout>`.
  Never a search's text, a slug a client sent, an IP or a client's own name.
- **Added up in memory, written at most once a window:** each instance holds the fields and writes them in one
  pipeline at most every 20 seconds, and at most 120 times a UTC day; past that, they wait for the next day's first
  write. The first count after a quiet window is written at once; the ones that follow within it go with the write
  that ends the window, kept alive by `waitUntil` (20 seconds, inside the route's 30-second `maxDuration`). So the
  commands depend on time, never on traffic: at most 120 writes per instance a day, each a few commands.
- **Best effort:** an instance stopped before its write loses what it held; a failed write is reported and dropped,
  never retried. The counts are a lower bound, for trends.
- **The client's name** comes from `initialize` (clients of the 2025 revisions name themselves only there), read
  after the server answered it, so `client:<category>` counts connections; a 2026-era client names itself on every
  request.

**Alternatives considered.** One write per request, as the chat's: exact, but the commands grow with the traffic, and
refusals could not be counted. Counting only tool calls: cheap, but blind to the clients and to the limits.

**Consequences.**

- (+) A flood of refusals costs no more Upstash commands than a quiet day; the limits can be checked against real use.
- (−) The counts can miss the last seconds of an instance; `waitUntil` keeps a function alive up to 20 seconds after a
  request, which costs a little function time.

## Amendment 2026-12-15: the resource, the prompt and the links

**Context.** The decision above names a summary resource and the `assess_fit` prompt without their shape. The chat
links each answer to the places on the site that show it (source chips, [ADR 0016](0016-source-chips-from-named-records.md));
an MCP client's answer is written by its own model, out of the server's reach, so chips cannot follow it.

**Decision** (owner decisions, 2026-12-15).

- **Links after a result:** a tool result that returned roles, skills, case studies or the working method is followed
  by a second text block, `{"links":[{"label","url"}]}`: every record returned (`returnedSources`, no answer to
  match), roles first, then skills by importance, case studies and the working method, at most 10, as absolute links
  built by code from the records' names and the page's anchors, the chat's (`lib/source-links.ts`). The result's JSON
  is unchanged, so the tool descriptions stay shared with the chat. The profile gets none. A failed read of the names
  costs the links, never the result.
- **`cv://summary`:** the text of `/llms.txt` (`siteSummary`), Markdown, from the server's own cached reads, so the
  site and the resource cannot differ. A failed read answers a fixed word, `unavailable`, and is reported.
- **`assess_fit`:** job match's rules ([ADR 0018](0018-job-match-as-a-two-step-chain.md)) for the client's model: one
  argument, the job description (at most 10 000 characters, job match's limit), placed in tags as data; requirements
  marked required or nice to have; what a CV cannot show left for the interview; Strong, Partial or Missing from the
  tools only, never from general knowledge; years from the tenure the tools give; the evidence cited with its link;
  a table, never a percentage or a score. The server reads nothing for it and calls no model.
- **Counted:** `resource:summary` (and `unavailable:resource:summary`) and `prompt:assess_fit`; never the description.

**Alternatives considered.** No links in the results, only in the resource: a smaller step, but a recruiter's
assistant could not point to the role or skill it talks about. Links inside the result's JSON: changes the shape the
shared descriptions promise. A free-form prompt with only the grounding rule: shorter, but answers would differ from
client to client and could carry a percentage, which job match never shows.

**Consequences.**

- (+) A client's answer can cite the page itself, as the chat's chips do; the links are built by code, never by a
  model.
- (+) The resource and `/llms.txt` are one function: a change to the summary reaches both.
- (−) A result costs three cached reads more for the names (kept per instance, so Neon is read once).
- (−) The prompt's rules are followed by a model the site does not control: it guides, it cannot enforce.

## Amendment 2026-12-15: the clients set out

**Context.** The limits per network address (10 a minute, 80 a day) assume one address per person. Claude's custom
connectors connect from Anthropic's cloud on every Claude client (claude.ai, the desktop and mobile apps), from
addresses all of Anthropic's customers share (Anthropic's own documentation, checked 2026-12-15); ChatGPT's connect
from OpenAI's cloud. Everyone using one of them would share one allowance, and a few conversations, at 3 to 7 requests
each, use it up. The MCP server is a showcase, secondary to the CV, the chat and job match.

**Decision** (owner decision, 2026-12-15: a few features that work well, scaled later, rather than many that do not).
The `/mcp` page and the home page's card set out only clients that connect from the visitor's own machine: Claude Code
and VS Code, plus "another client by its URL". The server is unchanged: a cloud client still connects, under the same
limits, and the page says that such a client reaches them sooner. To be reconsidered when the counters
(`client:claude`, `limited:minute`, `limited:day`) show demand from the cloud.

**Alternatives considered.**

- Every client set out, the same limits: nothing to build, but the page would promise a connector that fails after a
  few conversations.
- Higher limits for the address ranges Anthropic publishes: the connectors would work for more people and the address
  cannot be forged (Vercel's network sets it), but it is code with a security effect to keep in step with the
  published list; kept as the next step if the counters ask for it.
- No limit per address, only everyone's: one client could use up the day for all.
- A sign-in per person: correct limits, but against this ADR's public, no-auth decision, and a sign-up for reading a
  CV.

**Consequences.**

- (+) The page promises only what works for each visitor; nothing to keep in step.
- (+) The higher-limit option stays open: nothing here has to be undone.
- (−) No demonstration without installing anything: a visitor without Claude Code or VS Code cannot try it.
- (−) The optional stdio entry is dropped too (owner decision, the same day): the HTTP server already reaches the
  clients set out, so a client that speaks only stdio cannot use it.

## Amendment 2026-12-15: the limits after the first fit check

**Context.** The first test after the launch, from Claude Code on production: a question took 1 to 6 requests, but
`assess_fit` on a real job description (about 25 requirements) took 15 in a minute, and the limit of 10 refused 5, so
the client's model judged some requirements without their search; at 80 a day, an address had room for about five
fit checks. Claude Code passes a prompt command's arguments split at spaces (its documentation: "space-separated", no
quoting described), so the pasted description reached the prompt as its first word, and the rules ran on "About".

**Decision** (owner decision, 2026-12-15).

- **Per address: 30 a minute and 200 a day** (were 10 and 80), in `mcpAddressLimits`, so the route and the page stay
  one number. Everyone's daily limit is unchanged in the code and stays only in the environment: it remains the
  ceiling of the day, and of the Upstash commands.
- **The prompt takes 200 to 10 000 characters** (job match's limits): a shorter text is refused with a line that asks
  for the whole description, instead of the rules running on a word. The page tells Claude Code users to paste the
  description into a message, and states the lengths from the constant.

**Alternatives considered.** Keeping 10 a minute and saying a fit check is slow: the client does not wait and retry,
it reports the failures and guesses. Quoting the argument: not documented, so not promised. Reading the description
from the conversation instead of an argument: a prompt cannot.

**Consequences.**

- (+) A fit check runs whole; an address has room for about ten a day.
- (+) A cut description is refused with a reason, never judged.
- (−) One client can use more of everyone's daily allowance before its own limit stops it; the daily limit still
  bounds the total.
- (−) In Claude Code the prompt itself is of little use for a pasted description: the tools and a plain message do
  the same work.
