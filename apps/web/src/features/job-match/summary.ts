import type { InterviewItem, ResultRow } from "./contract";
import type { PageImportance } from "./coverage";

/** At most this many requirements are named on a line; the rest are counted ("and 2 more"). */
export const maxNamesPerLine = 3;

/** A name longer than this is cut at a word and ends with "…": the table has it in full. */
export const maxNameLength = 40;

/** A line's kind: the table's three matches, then what a CV cannot show. */
export type SummaryKind = "strong" | "partial" | "missing" | "interview";

/** Each line's label: the table's own words, so the page has one vocabulary (owner decision, 2026-12-10). */
export const summaryLabels = {
  strong: "Strong",
  partial: "Partial",
  missing: "Missing",
  interview: "For the interview",
} as const satisfies Record<SummaryKind, string>;

/**
 * Said after the interview line's label: those requirements are not rows of the table, and the note invites the
 * reader to raise them (owner decision, 2026-12-11; "a CV cannot show these" only said why they were missing).
 */
export const interviewNote = "worth asking about";

export interface SummaryLine {
  kind: SummaryKind;
  count: number;
  /** At most `maxNamesPerLine`, each cut to `maxNameLength`. */
  names: string[];
  /** How many more are counted but not named. */
  more: number;
}

export type Summary =
  | { kind: "lines"; lines: SummaryLine[] }
  /** Nothing to list: no requirement at all, or none counted and none for the interview. */
  | { kind: "sentence"; text: string };

/**
 * "Modern CSS architecture (CSS-in-JS, Tailwind, styled-components, etc.)" → "Modern CSS architecture (CSS-in-JS,
 * Tailwind…": cut at the last space before the limit, so no word is broken, and trailing punctuation dropped; a first
 * word longer than the limit is cut inside it.
 */
export function shortName(name: string): string {
  const text = name.trim();
  if (text.length <= maxNameLength) return text;
  const cut = text.slice(0, maxNameLength);
  const space = cut.lastIndexOf(" ");
  const kept = space > 0 ? cut.slice(0, space) : cut;
  return `${kept.replace(/[\s,;:·(-]+$/u, "")}…`;
}

function line(kind: SummaryKind, texts: readonly string[]): SummaryLine {
  return {
    kind,
    count: texts.length,
    names: texts.slice(0, maxNamesPerLine).map(shortName),
    more: Math.max(texts.length - maxNamesPerLine, 0),
  };
}

const rank = { high: 0, medium: 1, low: 2, "not-counted": 3 } as const satisfies Record<
  PageImportance,
  number
>;

export interface SummaryInput {
  rows: readonly ResultRow[];
  /** Each row's importance, at the row's index. */
  importances: readonly PageImportance[];
  forInterview: readonly InterviewItem[];
}

/**
 * The summary above the table (ADR 0018, amended 2026-12-10), written by code from the requirements' text, their
 * matches, the importance set and what is left for the interview: one line per match, in the table's words and order
 * (Strong, Partial, Missing), each with its count and first names, then what a CV cannot show. A line with nothing in
 * it is left out. Only counted requirements are listed (a Not counted one is in the table only); within a line the
 * most important come first, then the description's order, so the names shown are the ones that matter most.
 */
export function summaryOf({ rows, importances, forInterview }: SummaryInput): Summary {
  if (rows.length === 0 && forInterview.length === 0) {
    return { kind: "sentence", text: "No requirements were found in this description." };
  }
  const counted = rows
    .map((row, index) => ({ row, importance: importances[index] ?? "not-counted", index }))
    .filter(({ importance }) => importance !== "not-counted")
    .sort((a, b) => rank[a.importance] - rank[b.importance] || a.index - b.index);
  if (counted.length === 0 && forInterview.length === 0) {
    return { kind: "sentence", text: "Give at least one requirement an importance." };
  }

  const of = (match: ResultRow["match"]) =>
    counted.filter(({ row }) => row.match === match).map(({ row }) => row.text);
  const lines = [
    line("strong", of("strong")),
    line("partial", of("partial")),
    line("missing", of("missing")),
    line(
      "interview",
      forInterview.map(({ text }) => text),
    ),
  ].filter(({ count }) => count > 0);
  return { kind: "lines", lines };
}
