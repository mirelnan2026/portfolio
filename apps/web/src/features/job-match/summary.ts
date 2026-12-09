import { askedDuration } from "./asked-duration";
import type { InterviewItem, ResultRow } from "./contract";
import type { PageImportance } from "./coverage";

/** At most this many requirements are named in one sentence; the rest are counted ("and 2 more"). */
export const maxNamesPerSentence = 3;

/**
 * A requirement's name in curly quotes: a name may hold commas ("Pages you built yourself, with links"), and in a list
 * unquoted the reader could not see where one ends (preview pass, 2026-12-08).
 */
function quoted(name: string): string {
  return `“${name}”`;
}

/** "“A”", "“A” and “B”", "“A”, “B” and “C”", "“A”, “B”, “C” and 2 more": each name quoted, its note after it. */
function listed(names: readonly string[]): string {
  if (names.length > maxNamesPerSentence) {
    const shown = names.slice(0, maxNamesPerSentence).join(", ");
    return `${shown} and ${String(names.length - maxNamesPerSentence)} more`;
  }
  if (names.length === 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;
}

/** The names, then the verb that agrees with how many there are ("is" for one, "are" for several). */
function namesWith(names: readonly string[], one: string, several: string): string {
  return `${listed(names)} ${names.length === 1 ? one : several}`;
}

/**
 * How a Partial requirement fell short of the years asked, from the years check alone (never a count the check did
 * not give): fewer than asked, or none shown at all (only highlights cited). Null when the years are not why.
 */
function yearsShort(row: ResultRow): { asked: string; shown: "fewer" | "none" } | null {
  const { years } = row;
  if (years === null) return null;
  if (years.shown === null) return { asked: askedDuration(years.asked), shown: "none" };
  if (years.shown < years.asked) return { asked: askedDuration(years.asked), shown: "fewer" };
  return null;
}

/**
 * "It falls short on …": one requirement gets the ADR's clause ("…, showing fewer than the 5 years asked."); in a
 * list, each one short of its years carries it in brackets, so every duration stays next to its own requirement.
 */
function fallsShort(rows: readonly ResultRow[]): string {
  const [only] = rows;
  if (rows.length === 1 && only !== undefined) {
    const short = yearsShort(only);
    const name = quoted(only.text);
    if (short === null) return `It falls short on ${name}.`;
    return short.shown === "fewer"
      ? `It falls short on ${name}, showing fewer than the ${short.asked} asked.`
      : `It falls short on ${name}, without the ${short.asked} asked.`;
  }
  const names = rows.map((row) => {
    const short = yearsShort(row);
    const name = quoted(row.text);
    if (short === null) return name;
    return short.shown === "fewer"
      ? `${name} (fewer than the ${short.asked} asked)`
      : `${name} (without the ${short.asked} asked)`;
  });
  return `It falls short on ${listed(names)}.`;
}

/** "The CV strongly covers 2 of the 3 most important requirements: …", or its form for one, two, all or none. */
function coversMostImportant(high: readonly ResultRow[]): string {
  const strong = high.filter(({ match }) => match === "strong").map(({ text }) => quoted(text));
  if (high.length === 1) {
    return strong.length === 1
      ? `The CV strongly covers the most important requirement: ${listed(strong)}.`
      : "The CV does not strongly cover the most important requirement.";
  }
  const total = String(high.length);
  // Two read as "both" and "neither": "all 2" read as written by code (preview pass, 2026-12-09).
  const two = high.length === 2;
  if (strong.length === 0) {
    return two
      ? "The CV strongly covers neither of the two most important requirements."
      : `The CV strongly covers none of the ${total} most important requirements.`;
  }
  const share =
    strong.length === high.length
      ? two
        ? "both"
        : `all ${total}`
      : `${String(strong.length)} of the ${total}`;
  return `The CV strongly covers ${share} most important requirements: ${listed(strong)}.`;
}

export interface SummaryInput {
  rows: readonly ResultRow[];
  /** Each row's importance, at the row's index. */
  importances: readonly PageImportance[];
  forInterview: readonly InterviewItem[];
}

/**
 * The summary under the table (ADR 0018), written by code from the requirements' text, their matches, the importance
 * set, the years check and what is left for the interview: no sentence of it comes from the model. It follows the
 * importance, in the ADR's order: High (Strong, then Partial, then Missing), Medium or Low (Partial, then Missing; a
 * Strong one is not named, the table shows it), Not counted, then what a CV cannot show. Names are the requirements'
 * own text, as extracted, in the description's order.
 */
export function summarySentences({ rows, importances, forInterview }: SummaryInput): string[] {
  const importanceOf = (index: number): PageImportance => importances[index] ?? "not-counted";
  const placed = rows.map((row, index) => ({ row, importance: importanceOf(index) }));
  const where = (test: (importance: PageImportance) => boolean, match?: ResultRow["match"]) =>
    placed
      .filter(
        ({ row, importance }) => test(importance) && (match === undefined || row.match === match),
      )
      .map(({ row }) => row);
  const isHigh = (importance: PageImportance) => importance === "high";
  const isLess = (importance: PageImportance) => importance === "medium" || importance === "low";

  const sentences: string[] = [];
  const interview = forInterview.map(({ text }) => quoted(text));

  if (rows.length === 0) {
    if (interview.length === 0) return ["No requirements were found in this description."];
    sentences.push("Nothing in this description can be checked against a CV.");
  }

  const high = where(isHigh);
  if (high.length > 0) sentences.push(coversMostImportant(high));

  const highPartial = where(isHigh, "partial");
  if (highPartial.length > 0) sentences.push(fallsShort(highPartial));

  const highMissing = where(isHigh, "missing").map(({ text }) => quoted(text));
  if (highMissing.length > 0) {
    sentences.push(`${namesWith(highMissing, "is", "are")} not in the CV.`);
  }

  const lessPartial = where(isLess, "partial").map(({ text }) => quoted(text));
  const lessMissing = where(isLess, "missing").map(({ text }) => quoted(text));

  // Every High requirement Strong, yet the band is not Everything: the headline ("Most") and the first sentence
  // ("all 15") read differently unless the summary says what keeps it down (preview pass, 2026-12-08).
  const highAllStrong = high.length > 0 && highPartial.length === 0 && highMissing.length === 0;
  if (highAllStrong && lessPartial.length + lessMissing.length > 0) {
    sentences.push("Only requirements marked as less important keep the coverage from Everything.");
  }

  if (lessPartial.length > 0) {
    sentences.push(
      `${namesWith(lessPartial, "is", "are")} only partly covered, but marked as less important.`,
    );
  }

  if (lessMissing.length > 0) {
    sentences.push(
      `${namesWith(lessMissing, "is", "are")} not in the CV, but marked as less important.`,
    );
  }

  const notCounted = where((importance) => importance === "not-counted").length;
  if (notCounted > 0) {
    sentences.push(
      notCounted === 1
        ? "1 requirement is left out of the coverage."
        : `${String(notCounted)} requirements are left out of the coverage.`,
    );
  }

  if (interview.length > 0) {
    sentences.push(
      interview.length === 1
        ? `${listed(interview)} is left for the interview, since a CV cannot show it.`
        : `${listed(interview)} are left for the interview, since a CV cannot show them.`,
    );
  }

  return sentences;
}
