import type { MatchLevel, RequirementImportance } from "@mirelnan/ai";

/**
 * The importance the visitor sets for a requirement (ADR 0018): the computation reads only this, never the label
 * the description gave it, so a label the extraction got wrong is corrected here.
 */
export const pageImportances = ["high", "medium", "low", "not-counted"] as const;
export type PageImportance = (typeof pageImportances)[number];

/** What each option of the importance `<select>` reads. */
export const importanceLabels = {
  high: "High",
  medium: "Medium",
  low: "Low",
  "not-counted": "Not counted",
} as const satisfies Record<PageImportance, string>;

/** Each level weighs twice the one below (owner decision, 2026-12-05); Not counted takes no part. */
export const importanceWeights = {
  high: 4,
  medium: 2,
  low: 1,
  "not-counted": 0,
} as const satisfies Record<PageImportance, number>;

/**
 * Where a requirement starts, from its label, by one fixed rule chosen before any result: required → High, nice to
 * have → Low (the descriptions themselves say their optional items do not decide).
 */
export function startingImportance(label: RequirementImportance): PageImportance {
  return label === "required" ? "high" : "low";
}

/**
 * Points are counted in halves, so every sum and every comparison is on whole numbers (a Partial earns half its
 * weight): Strong earns `2w`, Partial `w`, Missing nothing, out of `2w`.
 */
export interface Points {
  /** What Strong requirements earn, in halves. */
  strong: number;
  /** What Partial requirements earn, in halves. */
  partial: number;
  /** Everything at stake, in halves. */
  total: number;
}

const earnedHalves: Record<MatchLevel, number> = { strong: 2, partial: 1, missing: 0 };

/** One requirement's points, in halves: what it puts at stake and what its match earns. */
export function rowPoints(
  match: MatchLevel,
  importance: PageImportance,
): { atStake: number; earned: number } {
  const weight = importanceWeights[importance];
  return { atStake: 2 * weight, earned: earnedHalves[match] * weight };
}

/** The weighted coverage of the rows, each with the importance at the same index. */
export function coveragePoints(
  rows: readonly { match: MatchLevel }[],
  importances: readonly PageImportance[],
): Points {
  const points: Points = { strong: 0, partial: 0, total: 0 };
  rows.forEach(({ match }, index) => {
    const { atStake, earned } = rowPoints(match, importances[index] ?? "not-counted");
    points.total += atStake;
    if (match === "strong") points.strong += earned;
    if (match === "partial") points.partial += earned;
  });
  return points;
}

export type CoverageBand = "everything" | "most" | "more-than-half" | "some" | "not-much";

/**
 * The band the coverage falls in, rounded down so it never overstates (ADR 0018): Everything only when every point
 * is earned (a single Partial rules it out), Most from three quarters, More than half over half, Some from a quarter,
 * Not much below (More than half added 2026-12-10: Some had covered a quarter to three quarters).
 * Null when nothing is at stake: there is no coverage to describe.
 */
export function coverageBand({ strong, partial, total }: Points): CoverageBand | null {
  if (total === 0) return null;
  const earned = strong + partial;
  if (earned === total) return "everything";
  if (4 * earned >= 3 * total) return "most";
  // Strictly over: at exactly half, "More than half" would be false (it never overstates).
  if (2 * earned > total) return "more-than-half";
  if (4 * earned >= total) return "some";
  return "not-much";
}

/** The band's sentence: its word (bold and in capitals on the page), then the rest in the reading colour. */
export const bandSentences = {
  everything: { word: "Everything", rest: "that matters to you is in the CV" },
  most: { word: "Most", rest: "of what matters to you is in the CV" },
  "more-than-half": { word: "More than half", rest: "of what matters to you is in the CV" },
  some: { word: "Some", rest: "of what matters to you is in the CV" },
  "not-much": { word: "Not much", rest: "of what matters to you is in the CV" },
} as const satisfies Record<CoverageBand, { word: string; rest: string }>;

/** A number of halves as points: "4", "½", "2½". */
export function formatPoints(halves: number): string {
  const whole = Math.floor(halves / 2);
  const half = halves % 2 === 1 ? "½" : "";
  return whole === 0 && half !== "" ? half : `${String(whole)}${half}`;
}
