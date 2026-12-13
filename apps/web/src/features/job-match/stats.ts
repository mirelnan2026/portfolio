import "server-only";
import type { MatchLevel } from "@mirelnan/ai";
import { createStatsCounter, type StatsCounterDeps } from "@/server/stats-store";
import type { AnalysisStats, AnalysisTiming, CountedRequirement } from "./contract";

/** Adds `by` to a field, creating it at 0 first. */
function bump(fields: Record<string, number>, field: string, by = 1): void {
  fields[field] = (fields[field] ?? 0) + by;
}

/** The bands an analysis's time is counted in: a sum gives the average, the bands show the slow ones. */
export function durationBand(durationMs: number): string {
  if (durationMs < 15_000) return "duration:<15s";
  if (durationMs < 30_000) return "duration:15-30s";
  if (durationMs < 45_000) return "duration:30-45s";
  return "duration:45s+";
}

/**
 * Each call's time and how many ran it, so each call's average is a division; a step that did not run adds none. The
 * band counts only analyses where a call ran: a request refused in a few milliseconds is not a visitor who waited
 * (code review, 2026-12-08: refusals filled the fastest band).
 */
function timingFields(fields: Record<string, number>, timing: AnalysisTiming): void {
  fields.durationMs = timing.durationMs;
  if (timing.extractMs !== null) {
    fields[durationBand(timing.durationMs)] = 1;
    fields["extract:runs"] = 1;
    fields["extract:ms"] = timing.extractMs;
  }
  if (timing.matchMs !== null) {
    fields["match:runs"] = 1;
    fields["match:ms"] = timing.matchMs;
  }
}

/**
 * The signals for improving the answers (owner decision, 2026-12-13): how often each of the code's rules changed the
 * model's answer (`rule:<rule>`), a technology or practice naming nothing the lists know, by kind and match
 * (`unlisted:<kind>:<match>`: a tool to add to them, its name never counted), and a CV skill the requirement names
 * answered Missing (`missingSkill:<slug>`: likely a wrong answer). Only values from fixed lists and the CV's slugs.
 */
function signalFields(
  fields: Record<string, number>,
  requirement: CountedRequirement,
  match: MatchLevel,
): void {
  for (const rule of requirement.rules) bump(fields, `rule:${rule}`);
  if (requirement.unlisted) bump(fields, `unlisted:${requirement.kind}:${match}`);
  if (match === "missing") {
    for (const slug of requirement.namedSkills) bump(fields, `missingSkill:${slug}`);
  }
}

/**
 * The fields one analysis adds to its day (ADR 0018): how it ended, its requirements by label and kind, how each was
 * matched, which records were cited, and its size, time (in all, per call, and its band) and cost (summed, so an average is a
 * division). A visitor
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
  timingFields(fields, stats);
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
    signalFields(fields, requirement, requirement.match);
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
