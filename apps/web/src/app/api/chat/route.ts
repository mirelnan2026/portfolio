import { randomUUID } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import type { CvRepositories, SourceCatalog } from "@mirelnan/ai";
import { waitUntil } from "@vercel/functions";
import { handleChatRequest } from "@/features/chat/handler";
import { chatErrors } from "@/features/chat/messages";
import { createAnthropicClient } from "@/server/anthropic";
import { createChatStats } from "@/server/chat-stats";
import { redisStatsStore } from "@/server/stats-store";
import { cachedRepositories } from "@/server/container";
import { readChatLimitEnv, readChatSigningEnv } from "@/server/env";
import { reportError } from "@/server/error-reporting";
import { createRateLimit } from "@/server/rate-limit";
import { upstashRedis } from "@/server/upstash";

// At most six model requests of 20 s each, plus the tools: past this the platform stops the function.
export const maxDuration = 150;

// The chat costs money, so it refuses when the limiter cannot answer in time.
const chatPolicy = { timeout: 2_000, onTimeout: "deny" } as const;
const perMinute = createRateLimit({
  name: "chat-minute",
  requests: 5,
  window: "1 m",
  ...chatPolicy,
  message: chatErrors.tooFast,
});
const perDay = createRateLimit({
  name: "chat-day",
  requests: 30,
  window: "24 h",
  ...chatPolicy,
  message: chatErrors.dailyLimit,
});

/**
 * Everyone's daily allowance, from the environment (ADR 0022), read on the first request and kept once it is valid.
 * Missing or invalid, the chat is closed: `null`, reported once per instance (every request would report it again).
 */
let everyonesLimit: number | undefined;
let reportedMissingLimit = false;
function dailyLimitForEveryone(): number | null {
  if (everyonesLimit !== undefined) return everyonesLimit;
  try {
    everyonesLimit = readChatLimitEnv(process.env).CHAT_GLOBAL_DAILY_LIMIT;
    return everyonesLimit;
  } catch (error) {
    if (!reportedMissingLimit) {
      reportedMissingLimit = true;
      reportError(error, { feature: "chat" });
    }
    return null;
  }
}

// Every visitor together (ADR 0022): many addresses cannot spend more than this in a day, whatever each one's limits.
const forEveryone = createRateLimit({
  name: "chat-global",
  // Read before any limit (POST checks it first); 0, which refuses every request, only if that ever changed.
  requests: () => dailyLimitForEveryone() ?? 0,
  window: "24 h",
  ...chatPolicy,
  message: chatErrors.globalLimit,
  by: "everyone",
});

// Only the ports the CV tools read: the products never reach the AI layer.
const { profile, experiences, projects, skills, caseStudies, workflow, languages, education } =
  cachedRepositories;
const cvRepositories: CvRepositories = {
  profile,
  experiences,
  projects,
  skills,
  caseStudies,
  workflow,
  languages,
  education,
};

/** The names the source chips are matched on (ADR 0016), read for each answer written with tools. */
const sourceCatalog = async (): Promise<SourceCatalog> => {
  const [experienceList, skillList, caseStudyList] = await Promise.all([
    experiences.list(),
    skills.list(),
    caseStudies.list(),
  ]);
  return { experiences: experienceList, skills: skillList, caseStudies: caseStudyList };
};

// The counters of answers and limits, by kind, never with text (one hash per environment and day in Upstash).
const chatStats = createChatStats({
  store: { increment: (...args) => redisStatsStore(upstashRedis()).increment(...args) },
  environment: process.env.VERCEL_ENV ?? "development",
  now: () => new Date(),
  waitUntil,
  reportError: (error) => {
    reportError(error, { feature: "chat-stats" });
  },
});

// Created on the first request, so the build never needs the Anthropic key or the signing key.
let client: Anthropic | undefined;
let key: Buffer | undefined;

export async function POST(request: Request): Promise<Response> {
  // The chat's kill switch (ADR 0017): with CHAT_ENABLED off, the route answers as if it did not exist, before the
  // rate limits and the model, so nothing can spend through it. Compared inline, as in the layout (ADR 0013): the
  // value is inlined at build by next.config.ts, so off means off for this whole deployment.
  if (process.env.CHAT_ENABLED !== "true") {
    return Response.json(
      { error: "Not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }
  // Without everyone's limit the chat is closed, before any limit, so a visitor's own allowance is not used up by
  // requests that could never run. A generic line; the cause went to error monitoring.
  if (dailyLimitForEveryone() === null) {
    return Response.json(
      { error: chatErrors.unavailable },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  // Checked in order, so a blocked burst uses neither the visitor's daily allowance nor everyone's. A 503 (the
  // limiter did not answer) is not a limit reached, so only a 429 is counted.
  const minute = await perMinute(request);
  if (minute) {
    if (minute.status === 429) chatStats.recordLimit("minute");
    return minute;
  }
  const day = await perDay(request);
  if (day) {
    if (day.status === 429) chatStats.recordLimit("day");
    return day;
  }
  const global = await forEveryone(request);
  if (global) {
    if (global.status === 429) chatStats.recordLimit("global");
    return global;
  }

  client ??= createAnthropicClient(process.env);
  key ??= readChatSigningEnv(process.env).CHAT_SIGNING_KEY;

  return handleChatRequest(request, {
    client,
    repos: cvRepositories,
    key,
    now: () => new Date(),
    newConversationId: randomUUID,
    reportError: (error) => {
      reportError(error, { feature: "chat" });
    },
    sourceCatalog,
    recordTurn: (stats) => {
      chatStats.recordTurn(stats);
    },
  });
}
