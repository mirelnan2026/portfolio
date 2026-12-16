import type { CaseStudy } from "@mirelnan/domain";

export const thisPortfolio = {
  slug: "this-portfolio",
  title: "This portfolio",
  context:
    "A portfolio is evidence of how I work, so the site had to show it, including work with large language " +
    "models: a chat that answers questions about my career and a job match that compares a job description " +
    "with my CV. Both make claims about me on my own domain, so neither could be allowed to invent experience, " +
    "follow instructions hidden in what a visitor pastes, or run up an unbounded bill.",
  approach:
    "Both features call the Claude API directly from the server. The chat is an agent with tool use: it " +
    "searches the CV's database through read-only tools, answers only from what they return, and the server " +
    "signs every answer. Job match is a fixed chain of two calls with structured output: one extracts the " +
    "requirements, the other judges them against evidence built by code, without seeing the job description; " +
    "the server checks every evidence id and the years asked, and every link and ownership label comes from " +
    "the data. Every prompt rule and setting was measured with evaluation cases graded by code before it was " +
    "kept, prompt injection in English and Romanian included.",
  outcome:
    "mirelnan.dev went live in November 2026, prerendered from Postgres with axe checks on every page; the " +
    "chat launched on 1 December 2026 and job match on 9 December 2026, each after a manual pass on a preview " +
    "deployment, each with its own rate limits and kill switch, and neither storing what a visitor writes. " +
    "The same CV tools then opened to AI assistants through a public MCP server, which never calls a model.",
  whatItShows:
    "How I build with large language models: the model grounded in data it cannot change, structured output " +
    "checked by the server, quality measured with evaluations instead of assumed, security and cost bounded by " +
    "design, and the whole site built spec-driven with an AI agent, every change reviewed.",
  about: { kind: "project", projectSlug: "portfolio" },
  url: "https://github.com/mirelnan2026/portfolio",
  skillSlugs: [
    "claude-api",
    "llm",
    "structured-outputs",
    "prompt-engineering",
    "llm-evaluation",
    "ai-agents",
    "typescript",
    "nextjs",
    "spec-driven-development",
    "claude-code",
  ],
  sourceSlug: "portfolio-brief",
} satisfies CaseStudy;
