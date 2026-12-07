import "server-only";
import type { AnalysisStats } from "@/features/job-match/handler";
import { createStatsCounter, type StatsCounterDeps } from "./stats-store";

/** Adds `by` to a field, creating it at 0 first. */
function bump(fields: Record<string, number>, field: string, by = 1): void {
  fields[field] = (fields[field] ?? 0) + by;
}

/**
 * The fields one analysis adds to its day (ADR 0018): how it ended, its requirements by label and kind, how each was
 * matched, which records were cited, and its size, time and cost (summed, so an average is a division). A visitor
 * who left adds only `outcome:abandoned` and its cost: it is not in `requests`, but its cost is in the day's. Numbers
 * and values from fixed lists only: never a word of the description or of a requirement.
 */
export function analysisFields(stats: AnalysisStats): Record<string, number> {
  const fields: Record<string, number> = {
    inputTokens: stats.inputTokens,
    outputTokens: stats.outputTokens,
    costMicroUsd: stats.costMicroUsd,
    [`outcome:${stats.outcome}`]: 1,
  };
  if (stats.outcome === "abandoned") return fields;

  fields.requests = 1;
  fields.inputChars = stats.inputChars;
  fields.durationMs = stats.durationMs;
  if (stats.outcome === "failed") {
    fields[`failed:${stats.failure}`] = 1;
    return fields;
  }
  if (stats.outcome === "not-a-job-description") return fields;

  if (stats.atLimit) fields.atLimit = 1;
  fields.requirements = stats.requirements.length;
  // Each record once per analysis: the count says in how many analyses it was cited, not how many rows cited it.
  const cited = new Set<string>();
  for (const requirement of stats.requirements) {
    bump(fields, `importance:${requirement.importance}`);
    if (requirement.match === null) {
      bump(fields, "notCheckable");
      continue;
    }
    bump(fields, `${requirement.match}:${requirement.importance}`);
    if (requirement.match !== "strong")
      bump(fields, `${requirement.match}Kind:${requirement.kind}`);
    for (const id of requirement.evidenceIds) cited.add(id);
  }
  for (const id of cited) fields[`evidence:${id}`] = 1;
  return fields;
}

/** What job match's counters need: the shared counter's dependencies, without the feature it names itself. */
export type JobMatchStatsDeps = Omit<StatsCounterDeps, "feature">;

/** Job match's counters, in `jobmatch:stats:<env>:<day>` (written after the response; a failed write is reported). */
export function createJobMatchStats(deps: JobMatchStatsDeps) {
  const count = createStatsCounter({ ...deps, feature: "jobmatch" });
  return {
    recordAnalysis(stats: AnalysisStats): void {
      count(analysisFields(stats));
    },
    /** An analysis refused by a rate limit: which one, so each limit can be checked against real visitors. */
    recordLimit(limit: "minute" | "day" | "global"): void {
      count({ [`limited:${limit}`]: 1 });
    },
  };
}
