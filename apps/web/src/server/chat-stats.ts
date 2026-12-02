import "server-only";
import type { TurnStats } from "@/features/chat/handler";

/** Counters are kept 90 days, then Redis deletes them: enough for trends, nothing kept for good. */
export const statsTtlSeconds = 90 * 24 * 60 * 60;

/** The question numbers counted one by one; a conversation holds at most 10 questions (`chatLimits.maxMessages`). */
const maxCountedQuestion = 10;

/** The part of the Redis client the counters use: increments in one round trip, and the key's expiry. */
export interface StatsStore {
  increment(
    key: string,
    fields: Readonly<Record<string, number>>,
    ttlSeconds: number,
  ): Promise<void>;
}

/**
 * One hash per environment and UTC day, so a preview's tests never mix with visitors (the database is shared by
 * production, previews and local runs): `chat:stats:production:2026-12-01`.
 */
export function statsKey(environment: string, day: Date): string {
  return `chat:stats:${environment}:${day.toISOString().slice(0, 10)}`;
}

/**
 * The fields one question adds to its day: a count of questions, its outcome, its number in the conversation, each
 * chip's id, the requests and milliseconds it took, and its tokens and cost (summed, so an average is a division).
 * A question whose visitor left adds only `abandoned` and its cost: it is not in `turns`, but its cost is in the day's.
 * Counts only: no text.
 */
export function turnFields(stats: TurnStats): Record<string, number> {
  const cost = {
    inputTokens: stats.inputTokens,
    outputTokens: stats.outputTokens,
    costMicroUsd: stats.costMicroUsd,
  };
  if (stats.outcome === "abandoned") {
    return { abandoned: 1, ...cost };
  }
  const fields: Record<string, number> = {
    ...cost,
    turns: 1,
    [`outcome:${stats.outcome}`]: 1,
    [`question:${String(Math.min(Math.max(stats.question, 1), maxCountedQuestion))}`]: 1,
    steps: stats.steps,
    durationMs: stats.durationMs,
  };
  for (const source of stats.sources) {
    fields[`source:${source}`] = 1;
  }
  return fields;
}

export interface ChatStatsDeps {
  store: StatsStore;
  environment: string;
  now: () => Date;
  /** Keeps the function alive until the write is done (Vercel's `waitUntil`), so the answer never waits for it. */
  waitUntil: (promise: Promise<unknown>) => void;
  reportError: (error: unknown) => void;
}

/**
 * The chat's counters. Every write runs after the response, and a failed one is reported, never thrown: counting
 * must not cost a visitor an answer.
 */
export function createChatStats(deps: ChatStatsDeps) {
  const count = (fields: Record<string, number>) => {
    const write = deps.store
      .increment(statsKey(deps.environment, deps.now()), fields, statsTtlSeconds)
      .catch((error: unknown) => {
        deps.reportError(error);
      });
    deps.waitUntil(write);
  };
  return {
    recordTurn(stats: TurnStats): void {
      count(turnFields(stats));
    },
    /** A question refused by a rate limit: which one, so the limits can be checked against real visitors. */
    recordLimit(limit: "minute" | "day"): void {
      count({ [`limited:${limit}`]: 1 });
    },
  };
}

/** The pipeline calls the store makes, so a test can stand in for Upstash. */
interface StatsPipeline {
  hincrby(key: string, field: string, increment: number): unknown;
  expire(key: string, seconds: number): unknown;
  exec(): Promise<unknown>;
}

/** The store on Upstash: every increment and the expiry in one pipeline, one HTTP request. */
export function redisStatsStore(redis: { pipeline(): StatsPipeline }): StatsStore {
  return {
    async increment(key, fields, ttlSeconds) {
      const pipeline = redis.pipeline();
      for (const [field, by] of Object.entries(fields)) {
        pipeline.hincrby(key, field, by);
      }
      // Set again on every write: the key lives 90 days after its day's last question, and never without an expiry.
      pipeline.expire(key, ttlSeconds);
      await pipeline.exec();
    },
  };
}
