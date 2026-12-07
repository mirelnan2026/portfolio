import { type MatchLevel, matchLevels } from "@mirelnan/ai";
import type { ResultRow } from "./contract";

/** A row with its place in the response, which keys its importance: the order on the page never does. */
export interface PlacedRow {
  row: ResultRow;
  index: number;
}

export interface MatchGroup {
  match: MatchLevel;
  rows: PlacedRow[];
}

/** What each group's heading reads, before its count ("Strong · 2"). */
export const matchLabels = {
  strong: "Strong",
  partial: "Partial",
  missing: "Missing",
} as const satisfies Record<MatchLevel, string>;

/**
 * The rows grouped by match (ADR 0018): Strong, then Partial, then Missing; inside a group, required before nice to
 * have, then the description's order. Computed once, when the result arrives, and never from the importance, so a
 * changed importance never moves a row (WCAG 3.2.2). A group with no rows is left out (never "Partial · 0").
 */
export function groupRows(rows: readonly ResultRow[]): MatchGroup[] {
  const placed = rows.map((row, index) => ({ row, index }));
  return matchLevels.flatMap((match) => {
    const inGroup = placed.filter(({ row }) => row.match === match);
    const ordered = [
      ...inGroup.filter(({ row }) => row.importance === "required"),
      ...inGroup.filter(({ row }) => row.importance !== "required"),
    ];
    return ordered.length === 0 ? [] : [{ match, rows: ordered }];
  });
}
