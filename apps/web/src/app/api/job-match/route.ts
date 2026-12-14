import type Anthropic from "@anthropic-ai/sdk";
import { type EvidenceRepositories, loadEvidence } from "@mirelnan/ai";
import { waitUntil } from "@vercel/functions";
import { handleJobMatchRequest } from "@/features/job-match/handler";
import { jobMatchMessages } from "@/features/job-match/messages";
import { createAnthropicJobMatchModel } from "@/features/job-match/model";
import { createJobMatchStats } from "@/features/job-match/stats";
import { createAnthropicClient } from "@/server/anthropic";
import { cachedRepositories } from "@/server/container";
import { readJobMatchEnv } from "@/server/env";
import { reportError } from "@/server/error-reporting";
import { createRateLimit } from "@/server/rate-limit";
import { firstRefusal, type Guard, jsonContentType, sameOrigin } from "@/server/request-guards";
import { redisStatsStore } from "@/server/stats-store";
import { upstashRedis } from "@/server/upstash";

// Two calls of at most 30 s each, one retry each; the evidence read (10 s at most) runs alongside extract, so it adds
// no time of its own. Past this the platform stops the function.
export const maxDuration = 150;

// The counters of analyses and limits, by kind, never with text (one hash per environment and day in Upstash).
const jobMatchStats = createJobMatchStats({
  store: { increment: (...args) => redisStatsStore(upstashRedis()).increment(...args) },
  environment: process.env.VERCEL_ENV ?? "development",
  now: () => new Date(),
  waitUntil,
  reportError: (error) => {
    reportError(error, { feature: "job-match-stats" });
  },
});

/**
 * Everyone's daily allowance, from the environment (ADR 0018), read on the first request and kept once it is valid.
 * Missing or invalid, job match is closed: `null`, reported once per instance (every request would report it again).
 */
let everyonesLimit: number | undefined;
let reportedMissingLimit = false;
function dailyLimitForEveryone(): number | null {
  if (everyonesLimit !== undefined) return everyonesLimit;
  try {
    everyonesLimit = readJobMatchEnv(process.env).JOB_MATCH_GLOBAL_DAILY_LIMIT;
    return everyonesLimit;
  } catch (error) {
    if (!reportedMissingLimit) {
      reportedMissingLimit = true;
      reportError(error, { feature: "job-match" });
    }
    return null;
  }
}

// Job match costs money, so every limit refuses when the limiter cannot answer in time (ADR 0018).
const policy = { timeout: 2_000, onTimeout: "deny" } as const;

/**
 * Without everyone's limit, job match is closed: checked before any limit, so a visitor's own allowance is not used
 * up by requests that could never run. A generic line; the cause went to error monitoring.
 */
const configured: Guard = () =>
  dailyLimitForEveryone() === null
    ? Response.json(
        { error: jobMatchMessages.unavailable },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      )
    : null;

/** A rate limit as a guard: a 429 is counted by which limit it was; a 503 (no answer in time) is not a limit. */
function counted(
  limit: (request: Request) => Promise<Response | null>,
  name: "minute" | "day" | "global",
): Guard {
  return async (request) => {
    const refusal = await limit(request);
    if (refusal?.status === 429) jobMatchStats.recordLimit(name);
    return refusal;
  };
}

/**
 * Checked in this order (ADR 0018): this site's own page and a JSON body (no Upstash call), then whether job match is
 * configured, then the visitor's own limits, so a blocked burst uses neither the visitor's daily allowance nor
 * everyone's; then everyone's, whose number lives only in the environment.
 */
const guards: readonly Guard[] = [
  sameOrigin,
  jsonContentType,
  configured,
  counted(
    createRateLimit({
      name: "job-match-minute",
      requests: 2,
      window: "1 m",
      ...policy,
      message: jobMatchMessages.tooFast,
    }),
    "minute",
  ),
  counted(
    createRateLimit({
      name: "job-match-day",
      requests: 5,
      window: "24 h",
      ...policy,
      message: jobMatchMessages.dailyLimit,
    }),
    "day",
  ),
  counted(
    createRateLimit({
      name: "job-match-global",
      // Read before any limit (POST checks it first); 0, which refuses every request, only if that ever changed.
      requests: () => dailyLimitForEveryone() ?? 0,
      window: "24 h",
      ...policy,
      message: jobMatchMessages.globalLimit,
      by: "everyone",
    }),
    "global",
  ),
];

// Only the ports the evidence reads: never the products, which are site context only.
const { experiences, projects, skills, caseStudies, languages, education, industries } =
  cachedRepositories;
const evidenceRepositories: EvidenceRepositories = {
  experiences,
  projects,
  skills,
  caseStudies,
  languages,
  education,
  industries,
};

// Created on the first request, so the build never needs the Anthropic key.
let client: Anthropic | undefined;

export async function POST(request: Request): Promise<Response> {
  // Job match's kill switch (ADR 0017): off, the route answers as if it did not exist, before any other check, so
  // nothing can spend through it. Compared inline (ADR 0013): next.config.ts inlines the value at build.
  if (process.env.JOB_MATCH_ENABLED !== "true") {
    return Response.json(
      { error: "Not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }
  const refusal = await firstRefusal(request, guards);
  if (refusal) return refusal;

  client ??= createAnthropicClient(process.env);

  return handleJobMatchRequest(request, {
    model: createAnthropicJobMatchModel({
      client,
      reportError: (error) => {
        reportError(error, { feature: "job-match" });
      },
    }),
    loadEvidence: (month) => loadEvidence(evidenceRepositories, month),
    now: () => new Date(),
    reportError: (error) => {
      reportError(error, { feature: "job-match" });
    },
    record: (stats) => {
      jobMatchStats.recordAnalysis(stats);
    },
  });
}
