import { randomUUID } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import type { CvRepositories, SourceCatalog } from "@mirelnan/ai";
import { waitUntil } from "@vercel/functions";
import { handleChatRequest } from "@/features/chat/handler";
import { chatErrors } from "@/features/chat/messages";
import { createAnthropicClient } from "@/server/anthropic";
import { createChatStats } from "@/server/chat-stats";
import { redisStatsStore } from "@/server/stats-store";
import { repositories } from "@/server/container";
import { readChatSigningEnv } from "@/server/env";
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

// Only the ports the CV tools read: the products never reach the AI layer.
const { profile, experiences, projects, skills, caseStudies, workflow, languages, education } =
  repositories;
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
  // Checked in order, so a blocked burst does not use the daily allowance. A 503 (the limiter did not answer) is not
  // a limit reached, so only a 429 is counted.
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
