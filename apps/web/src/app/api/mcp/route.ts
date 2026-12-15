import { toYearMonth } from "@mirelnan/domain";
import { waitUntil } from "@vercel/functions";
import { mcpAddressLimits } from "@/features/mcp/catalog";
import { createMcpRequestHandler } from "@/features/mcp/handler";
import { withSlugsFromLists } from "@/features/mcp/repositories";
import { createMcpStats, type McpRefusal } from "@/features/mcp/stats";
import { siteSummary } from "@/features/portfolio/llms";
import { siteUrl } from "@/lib/site";
import { cachedReads } from "@/server/cached-repositories";
import { repositories } from "@/server/container";
import { readMcpLimitEnv } from "@/server/env";
import { reportError } from "@/server/error-reporting";
import { createInstanceGate } from "@/server/instance-gate";
import { createRateLimit } from "@/server/rate-limit";
import { firstRefusal, type Guard, jsonContentType, noOtherSite } from "@/server/request-guards";
import { redisStatsStore } from "@/server/stats-store";
import { upstashRedis } from "@/server/upstash";

// A request reads the CV at most once (the first read after Neon's compute suspended took over 5 s); nothing else
// waits. Past this the platform stops the function.
export const maxDuration = 30;

// The counters (ADR 0023's 2026-12-15 counters amendment), added up in memory and written at most every 20 s per
// instance, 120 times a day at most, so a flood of refusals costs no more Upstash commands than a quiet day. The write
// that ends a window waits in `waitUntil`, well inside `maxDuration`.
const mcpStats = createMcpStats({
  store: { increment: (...args) => redisStatsStore(upstashRedis()).increment(...args) },
  environment: process.env.VERCEL_ENV ?? "development",
  now: () => new Date(),
  waitUntil,
  reportError: (error) => {
    reportError(error, { feature: "mcp-stats" });
  },
  windowMs: 20_000,
  maxWritesPerDay: 120,
});

/** A guard whose refusal is counted: another site's page by its 403, a limit by its 429, an Upstash timeout by its 503. */
function counted(guard: Guard, refusal: Exclude<McpRefusal, "timeout">): Guard {
  return async (request) => {
    const response = await guard(request);
    if (response?.status === 403 || response?.status === 429) mcpStats.recordRefusal(refusal);
    else if (response?.status === 503) mcpStats.recordRefusal("timeout");
    return response;
  };
}

const unavailable = () =>
  Response.json(
    { error: "The service is unavailable right now. Try again later." },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );

/**
 * Every client's daily allowance together, from the environment (ADR 0023), read on the first request and kept once
 * it is valid. Missing or invalid, the MCP server is closed: `null`, reported once per instance.
 */
let everyonesLimit: number | undefined;
let reportedMissingLimit = false;
function dailyLimitForEveryone(): number | null {
  if (everyonesLimit !== undefined) return everyonesLimit;
  try {
    everyonesLimit = readMcpLimitEnv(process.env).MCP_GLOBAL_DAILY_LIMIT;
    return everyonesLimit;
  } catch (error) {
    if (!reportedMissingLimit) {
      reportedMissingLimit = true;
      reportError(error, { feature: "mcp" });
    }
    return null;
  }
}

/** Without everyone's limit the server is closed, before any limit, so no client's own allowance is used up. */
const configured: Guard = () => (dailyLimitForEveryone() === null ? unavailable() : null);

// The limits share the Upstash database with the chat and job match, so the MCP server never ranks above the site
// (owner decision, 2026-12-14): an Upstash timeout refuses, as on the routes that cost money.
const policy = { timeout: 2_000, onTimeout: "deny" } as const;

/**
 * Checked in this order (ADR 0023): another site's page refused and a JSON body, then whether the server is
 * configured, with no Upstash call; then this instance's own gate, in memory, so a flood is turned away without one;
 * then everyone's daily limit before the client's own, because once everyone's is used up the limiter keeps that
 * answer in memory and the requests that follow cost no Upstash command; then the client's minute and day.
 */
const guards: readonly Guard[] = [
  counted(noOtherSite, "origin"),
  jsonContentType,
  configured,
  counted(createInstanceGate({ requests: 60, windowMs: 60_000 }), "gate"),
  counted(
    createRateLimit({
      name: "mcp-global",
      // Read before any limit (`configured`); 0, which refuses every request, only if that ever changed.
      requests: () => dailyLimitForEveryone() ?? 0,
      window: "24 h",
      ...policy,
      by: "everyone",
    }),
    "global",
  ),
  counted(
    createRateLimit({
      name: "mcp-minute",
      requests: mcpAddressLimits.perMinute,
      window: "1 m",
      ...policy,
    }),
    "minute",
  ),
  counted(
    createRateLimit({
      name: "mcp-day",
      requests: mcpAddressLimits.perDay,
      window: "24 h",
      ...policy,
    }),
    "day",
  ),
];

// The MCP server's own cache of the CV reads (MCP step 2), apart from the chat's and job match's, so its traffic
// cannot push their entries out; a slug is looked up in the kept list, never read on its own. Only the ports the
// tools read: never `products`.
const { profile, experiences, projects, skills, caseStudies, workflow, languages, education } =
  repositories;
const repos = withSlugsFromLists(
  cachedReads({
    profile,
    experiences,
    projects,
    skills,
    caseStudies,
    workflow,
    languages,
    education,
  }),
);

/**
 * The resource `cv://summary`: the text of /llms.txt, written by the portfolio feature (which the MCP feature cannot
 * import, ADR 0020) from the MCP server's own cached reads, with the tenure up to this month.
 */
async function summary(): Promise<string> {
  const [
    profileRecord,
    experienceList,
    projectList,
    skillList,
    caseStudyList,
    workflowSteps,
    educationList,
    languageList,
  ] = await Promise.all([
    repos.profile.get(),
    repos.experiences.list(),
    repos.projects.list(),
    repos.skills.list(),
    repos.caseStudies.list(),
    repos.workflow.list(),
    repos.education.list(),
    repos.languages.list(),
  ]);
  return siteSummary(
    {
      profile: profileRecord,
      experiences: experienceList,
      projects: projectList,
      skills: skillList,
      caseStudies: caseStudyList,
      workflow: workflowSteps,
      education: educationList,
      languages: languageList,
    },
    toYearMonth(new Date()),
    siteUrl,
  );
}

const handleMcp = createMcpRequestHandler({
  repos,
  summary,
  now: () => new Date(),
  reportError: (error) => {
    reportError(error, { feature: "mcp" });
  },
  recordTool: (name, outcome) => {
    mcpStats.recordTool(name, outcome);
  },
  recordRead: (read, outcome) => {
    mcpStats.recordRead(read, outcome);
  },
  recordExchange: (exchange) => {
    mcpStats.recordExchange(exchange);
  },
});

/**
 * Every MCP message is a POST. GET and DELETE (a 2025 client opening or ending a session, which a stateless server has
 * none of) are answered 405 by Next, as for every method a route does not export.
 */
export async function POST(request: Request): Promise<Response> {
  // The MCP server's switch (ADR 0013, ADR 0023): off, the route answers as if it did not exist, before any other
  // check. Compared inline: next.config.ts inlines the value at build.
  if (process.env.MCP_ENABLED !== "true") {
    return Response.json(
      { error: "Not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }
  const refusal = await firstRefusal(request, guards);
  if (refusal) return refusal;
  return handleMcp(request);
}
