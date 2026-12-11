import type { InterviewItem, ResultRow } from "./contract";
import {
  type CoverageBand,
  coverageBand,
  coveragePoints,
  type PageImportance,
  rowPoints,
  startingImportance,
} from "./coverage";
import type { ShownResult } from "./reducer";
import { type Summary, summaryOf } from "./summary";

/** A row as the page holds it, with the importance the visitor set and the points it puts at stake and earns. */
export interface DebugRow extends ResultRow {
  /** What the page started it at, from the description's label (High for required, Low for nice to have). */
  startingImportance: PageImportance;
  /** What the page uses now: the starting one unless the visitor changed it. */
  pageImportance: PageImportance;
  /** In points, as the "How it is calculated" table shows them (½ is 0.5). */
  points: { atStake: number; earned: number };
}

/**
 * Everything the job match page holds about one result, to judge it outside the page (ADR 0021): the text it
 * answered, each row with its evidence and importance, what is left for the interview, the coverage and the summary,
 * and the build that produced it. Built only off production; nothing in it is sent anywhere.
 */
export interface JobMatchDebugData {
  kind: "job-match-debug";
  version: 1;
  /** The deployment: "preview@1a2b3c4", or "local". */
  build: string;
  copiedAt: string;
  description: string;
  atLimit: boolean;
  coverage: { earned: number; total: number; band: CoverageBand | null };
  summary: Summary;
  rows: DebugRow[];
  forInterview: InterviewItem[];
}

/** The page's result as one JSON-ready object, rows in the description's order (the table groups them by match). */
export function debugDataOf(result: ShownResult, build: string, now: Date): JobMatchDebugData {
  const { rows, importances, forInterview } = result;
  const points = coveragePoints(rows, importances);
  return {
    kind: "job-match-debug",
    version: 1,
    build,
    copiedAt: now.toISOString(),
    description: result.analysedText,
    atLimit: result.atLimit,
    coverage: {
      earned: (points.strong + points.partial) / 2,
      total: points.total / 2,
      band: coverageBand(points),
    },
    summary: summaryOf({ rows, importances, forInterview }),
    rows: rows.map((row, index) => {
      const pageImportance = importances[index] ?? "not-counted";
      const { atStake, earned } = rowPoints(row.match, pageImportance);
      return {
        ...row,
        startingImportance: startingImportance(row.importance),
        pageImportance,
        points: { atStake: atStake / 2, earned: earned / 2 },
      };
    }),
    forInterview,
  };
}
