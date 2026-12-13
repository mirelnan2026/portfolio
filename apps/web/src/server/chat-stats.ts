import "server-only";
import type { TurnStats } from "@/features/chat/handler";
import { createStatsCounter, type StatsCounterDeps } from "./stats-store";

/** The question numbers counted one by one; a conversation holds at most 10 questions (`chatLimits.maxMessages`). */
const maxCountedQuestion = 10;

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

/** What the chat's counters need: the shared counter's dependencies, without the feature it names itself. */
export type ChatStatsDeps = Omit<StatsCounterDeps, "feature">;

/** The chat's counters, in `chat:stats:<env>:<day>` (written after the response; a failed write is reported). */
export function createChatStats(deps: ChatStatsDeps) {
  const count = createStatsCounter({ ...deps, feature: "chat" });
  return {
    recordTurn(stats: TurnStats): void {
      count(turnFields(stats));
    },
    /** A question refused by a rate limit: which one, so the limits can be checked against real visitors. */
    recordLimit(limit: "minute" | "day" | "global"): void {
      count({ [`limited:${limit}`]: 1 });
    },
  };
}
