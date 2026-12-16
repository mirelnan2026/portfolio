import type { NextConfig } from "next";
import { debugToolsEnv, isProductionDeployment } from "./src/lib/deployment";
import { securityHeaders } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  // The Next 16 rendering model: a page is prerendered unless it reads request data, and
  // `"use cache"` marks the data that can be cached. Data loading uses it from step 4c.
  cacheComponents: true,
  // Links prefetch one shared static shell per route (recommended with Cache Components).
  partialPrefetching: true,
  // `next dev` would write an AGENTS.md; the agent instructions live in the root CLAUDE.md.
  agentRules: false,
  experimental: {
    // On by default since Next 16.5 ("security"): `next dev` wrote AGENTS.md again, with a block telling agents to
    // follow its upgrade reminders. Security updates come from Dependabot and `pnpm audit` in CI instead; with
    // `false`, `next dev` also removes the block, and the file once it is empty.
    agentUpgrade: false,
  },
  // No "X-Powered-By: Next.js": it tells an attacker which framework to probe.
  poweredByHeader: false,
  // Inlined at build, so `process.env.CHAT_ENABLED === "true"` in the root layout is a constant: when it is false
  // the bundler drops the ChatPanel import, and none of the chat's JavaScript reaches the page.
  // JOB_MATCH_ENABLED is job match's kill switch, compared inline in its route and, once they exist, its entry points.
  // MCP_ENABLED is the MCP server's switch, compared inline in its route (ADR 0023).
  // E2E_ERROR_PAGES adds the test hook that throws on `?e2e-error=page|global`: set in CI only, never on Vercel.
  // DEBUG_TOOLS and DEBUG_BUILD come from VERCEL_ENV, never set by hand: empty on production, so the debug tools'
  // code is dropped there (ADR 0021).
  env: {
    CHAT_ENABLED: process.env.CHAT_ENABLED ?? "",
    JOB_MATCH_ENABLED: process.env.JOB_MATCH_ENABLED ?? "",
    MCP_ENABLED: process.env.MCP_ENABLED ?? "",
    E2E_ERROR_PAGES: process.env.E2E_ERROR_PAGES ?? "",
    ...debugToolsEnv(process.env),
  },
  // Next asks for a promise; the list is known at build time.
  headers: () =>
    Promise.resolve([
      {
        source: "/:path*",
        headers: securityHeaders({
          production: isProductionDeployment(),
          development: process.env.NODE_ENV === "development",
        }),
      },
    ]),
  // Tailwind v4 runs as a Turbopack loader on every CSS file (no PostCSS config needed).
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
