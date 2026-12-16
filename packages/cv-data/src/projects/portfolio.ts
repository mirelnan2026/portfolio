import type { Project } from "@mirelnan/domain";

/** This site. Only released, public facts from the project brief; the numbers and unreleased plans stay there. */
export const portfolio = {
  slug: "portfolio",
  name: "mirelnan.dev",
  summary:
    "My portfolio site: a layered TypeScript monorepo with a Next.js app prerendered from Postgres, " +
    "built spec-driven with an AI agent.",
  period: { start: "2026-11", end: null },
  releasedOn: "2026-11",
  offlineSince: null,
  links: {
    website: "https://mirelnan.dev",
    repository: "https://github.com/mirelnan2026/portfolio",
    archive: null,
    mobileApp: null,
  },
  highlights: [
    {
      body:
        "Designed a layered monorepo (pnpm workspaces and Turborepo): a pure domain package with zod schemas " +
        "and repository interfaces, a Postgres adapter with Drizzle, and a Next.js app that reads only through " +
        "those interfaces, with the import rules enforced by ESLint.",
      featured: null,
      sourceSlug: "portfolio-brief",
    },
    {
      body:
        "Every claim on the site points to a registered source and is validated before the seed writes it; " +
        "the page is prerendered from Postgres at build time and served from a CDN.",
      featured: null,
      sourceSlug: "portfolio-brief",
    },
    {
      body:
        "Enforced WCAG 2.2 AA in CI: axe runs on every page in the light and dark themes, on desktop and on " +
        "a phone, and any violation fails the pull request.",
      featured: null,
      sourceSlug: "portfolio-brief",
    },
    {
      body:
        "Set a security baseline: a Content Security Policy, HSTS preload, a read-only database role, CI " +
        "actions pinned to a commit, CodeQL, Dependabot and secret scanning.",
      featured: null,
      sourceSlug: "portfolio-brief",
    },
    {
      body:
        "Built it spec-driven with Claude Code: I specify each step, the agent implements and checks it, and " +
        "since the first deploy I review and merge every change through a pull request with CI and a preview " +
        "deployment.",
      featured: null,
      sourceSlug: "portfolio-brief",
    },
    {
      body:
        'Built an "Ask about me" chat on the Claude API that answers only through tool calls over the CV\'s ' +
        'database, says "not in the CV" when a fact is missing, and links each answer to the records it names.',
      featured: null,
      sourceSlug: "portfolio-brief",
    },
    {
      body:
        "Kept the chat's history in the browser without trusting it: the server signs every answer with HMAC, " +
        "together with the tools it was written from, and drops any answer that was forged or moved.",
      featured: null,
      sourceSlug: "portfolio-brief",
    },
    {
      body:
        "Bounded the chat's cost and abuse: at most six model requests per question, rate limits per visitor, " +
        "a kill switch that takes it offline, and the cost of every question counted in daily counters, " +
        "without keeping any question or answer.",
      featured: null,
      sourceSlug: "portfolio-brief",
    },
    {
      body:
        "Measured the chat's answers instead of assuming them: evaluation cases graded by code, never by " +
        "another model, a measured baseline, and one variable changed at a time before a prompt rule or a " +
        "setting is kept.",
      featured: null,
      sourceSlug: "portfolio-brief",
    },
    // Job match's pass (2026-12-09). Appended, not inserted first as the brief lists it: a highlight's position is its
    // evidence id in job match (project-highlight:portfolio:<n>), so earlier ids stay stable; the card's place on the
    // home page comes from its rank.
    {
      body:
        'Built two AI features on the Claude API: an "Ask about me" chat that answers only through tool calls ' +
        "over the CV's database and links its sources, and a job match whose two structured-output calls are " +
        "checked by the server against the CV's records, both measured with evaluations.",
      featured: { title: "AI features on the Claude API", rank: 1 },
      sourceSlug: "portfolio-brief",
    },
    {
      body:
        "Built a job match on the Claude API: a visitor pastes a job description and gets each requirement " +
        "with the CV's evidence and how well it matches (Strong, Partial or Missing), weighted by the " +
        "importance they set.",
      featured: null,
      sourceSlug: "portfolio-brief",
    },
    {
      body:
        "Made job match a fixed chain of two structured-output calls rather than an agent: the first extracts " +
        "the requirements, the second judges them against evidence built by code, without ever seeing the job " +
        "description, so instructions hidden in it cannot reach the judgement.",
      featured: null,
      sourceSlug: "portfolio-brief",
    },
    {
      body:
        "Kept every claim job match makes about me checkable: the server verifies each evidence id and checks " +
        "the years asked in code, the model writes no free text, and every link and ownership label is built " +
        "from the data.",
      featured: null,
      sourceSlug: "portfolio-brief",
    },
    {
      body:
        "Measured job match before launch and bounded it after: each call evaluated on its own cases graded " +
        "by code, prompt injection in English and Romanian included, then rate limits per visitor, a daily " +
        "limit for all visitors, a kill switch, and nothing the visitor pastes stored.",
      featured: null,
      sourceSlug: "portfolio-brief",
    },
    // The MCP server's pass (owner, 2026-12-16). Appended, like job match's, so earlier evidence ids stay stable.
    {
      body:
        "Built a public MCP server that lets AI assistants read my CV: the chat's eight read-only tools, defined " +
        "once and shared, the CV summary as a resource and a fit-check prompt that the client's own model runs, " +
        "so a request costs no model spend; a stateless Streamable HTTP route of the Next.js app, guarded by an " +
        "Origin check and rate limits.",
      featured: null,
      sourceSlug: "portfolio-brief",
    },
    {
      body:
        "Recorded the project's architecture decisions as ADRs, each with its context, the decision, the " +
        "alternatives considered and the consequences; a decision is never rewritten: a changed one gets a new " +
        "record that supersedes the old.",
      featured: null,
      sourceSlug: "portfolio-brief",
    },
  ],
  skills: [
    { skillSlug: "typescript", contextNote: null, sourceSlug: "portfolio-brief" },
    {
      skillSlug: "react",
      contextNote: "Server Components, through the Next.js App Router",
      sourceSlug: "portfolio-brief",
    },
    { skillSlug: "spec-driven-development", contextNote: null, sourceSlug: "portfolio-brief" },
    {
      skillSlug: "claude-code",
      contextNote:
        "The agent that implements each step from a written specification; every change reviewed and " +
        "merged through a pull request",
      sourceSlug: "portfolio-brief",
    },
    {
      skillSlug: "ai-driven-development",
      contextNote:
        "The site and its AI features built by an AI agent inside a spec-driven, reviewed workflow",
      sourceSlug: "portfolio-brief",
    },
    {
      skillSlug: "postgresql",
      contextNote: "Neon, through Drizzle",
      sourceSlug: "portfolio-brief",
    },
    { skillSlug: "zod", contextNote: null, sourceSlug: "portfolio-brief" },
    { skillSlug: "vitest", contextNote: null, sourceSlug: "portfolio-brief" },
    {
      skillSlug: "e2e",
      contextNote: "axe on every page, desktop and phone, light and dark",
      sourceSlug: "portfolio-brief",
    },
    {
      skillSlug: "ci-cd",
      contextNote: "GitHub Actions, with a throwaway Postgres",
      sourceSlug: "portfolio-brief",
    },
    { skillSlug: "git", contextNote: null, sourceSlug: "portfolio-brief" },
    {
      skillSlug: "github",
      contextNote: "The public repository, pull requests and CI on GitHub Actions",
      sourceSlug: "portfolio-brief",
    },
    {
      skillSlug: "code-review",
      contextNote: "Every step reviewed before its pull request",
      sourceSlug: "portfolio-brief",
    },
    { skillSlug: "nodejs", contextNote: null, sourceSlug: "portfolio-brief" },
    { skillSlug: "responsive-web-design", contextNote: null, sourceSlug: "portfolio-brief" },
    {
      skillSlug: "nextjs",
      contextNote: "App Router with Server Components, prerendered from the database at build",
      sourceSlug: "portfolio-brief",
    },
    {
      skillSlug: "tailwind-css",
      contextNote: "OKLCH colour tokens in both themes, container queries",
      sourceSlug: "portfolio-brief",
    },
    {
      skillSlug: "wcag",
      contextNote: "WCAG 2.2 AA enforced in CI with axe on every page",
      sourceSlug: "portfolio-brief",
    },
    {
      skillSlug: "turborepo",
      contextNote: "Task caching in a monorepo of layered packages",
      sourceSlug: "portfolio-brief",
    },
    {
      skillSlug: "playwright",
      contextNote: "End-to-end tests on every page, desktop and phone, light and dark",
      sourceSlug: "portfolio-brief",
    },
    {
      skillSlug: "vercel",
      contextNote: "A protected preview on every pull request; production on merge",
      sourceSlug: "portfolio-brief",
    },
    {
      skillSlug: "sentry",
      contextNote: "Server-side error monitoring, with no visitor data in any event",
      sourceSlug: "portfolio-brief",
    },
    {
      skillSlug: "software-observability",
      contextNote: "Server errors grouped into issues in Sentry, with email alerts",
      sourceSlug: "portfolio-brief",
    },
    {
      skillSlug: "ai-agents",
      contextNote: "A chat with Claude that answers only through tool calls over the CV's database",
      sourceSlug: "portfolio-brief",
    },
    {
      skillSlug: "redis",
      contextNote: "Upstash Redis for the rate limits and daily counters of the chat and job match",
      sourceSlug: "portfolio-brief",
    },
    {
      skillSlug: "claude-api",
      contextNote:
        "The chat (tool use) and job match (two structured-output calls) call the Claude API directly, on " +
        "Haiku 5.5",
      sourceSlug: "portfolio-brief",
    },
    {
      skillSlug: "llm",
      contextNote:
        "Two features grounded in the CV's database: a chat through tool calls and a job match checked by the " +
        "server, both with measured answers",
      sourceSlug: "portfolio-brief",
    },
    {
      skillSlug: "prompt-engineering",
      contextNote:
        "The prompts of the chat and of job match's two calls: every rule measured with the evaluations " +
        "before it is kept",
      sourceSlug: "portfolio-brief",
    },
    {
      skillSlug: "llm-evaluation",
      contextNote:
        "Evaluation cases graded by code, never by a model, for the chat and each of job match's calls, " +
        "with a measured baseline and one variable changed at a time",
      sourceSlug: "portfolio-brief",
    },
    // Owner decision, 2026-12-07 (confirmed 2026-12-09): the chat is an agent loop with tool use. No context note,
    // as decided; the brief's Data tab records the link.
    { skillSlug: "agentic-ai-development", contextNote: null, sourceSlug: "portfolio-brief" },
    {
      skillSlug: "structured-outputs",
      contextNote:
        "Job match's two calls: a zod schema fixes the shape, the server validates it again and checks " +
        "every evidence id",
      sourceSlug: "portfolio-brief",
    },
    {
      skillSlug: "mcp",
      contextNote:
        "A public, read-only MCP server over the CV's tools, as a route of the Next.js app; it never calls a model",
      sourceSlug: "portfolio-brief",
    },
  ],
  sourceSlug: "portfolio-brief",
} satisfies Project;
