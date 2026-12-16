import type { CaseStudy } from "@mirelnan/domain";

export const thisPortfolio = {
  slug: "this-portfolio",
  title: "This portfolio",
  context:
    "A portfolio should show how I work, including with large language models: a chat that answers questions " +
    "about my career and a job match that compares a job description with my CV. Both make claims about me, so " +
    "neither may invent experience, obey instructions hidden in what a visitor pastes, or run up an unbounded bill.",
  approach:
    "Both features call the Claude API from the server. The chat is an agent that answers only from read-only " +
    "tools over the CV's database, and the server signs every answer. Job match is two structured-output calls: " +
    "one extracts the requirements, the other judges them against evidence built by code, without seeing the " +
    "job description; the server checks every evidence id. Every prompt rule was measured with evaluations " +
    "graded by code, prompt injection included.",
  outcome:
    "mirelnan.dev went live first, then the chat and job match, each with its own rate limits and kill switch, " +
    "neither storing what a visitor writes. The same CV tools then opened to AI assistants through a public MCP " +
    "server, which never calls a model.",
  whatItShows:
    "How I build with large language models: the model grounded in data it cannot change, structured output " +
    "checked by the server, quality measured with evaluations instead of assumed, cost and security bounded by " +
    "design, and the site built spec-driven with an AI agent, every change reviewed.",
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
