import type {
  ExtractedRequirement,
  ExtractResult,
  RequirementImportance,
  RequirementKind,
} from "@mirelnan/ai";

/**
 * A requirement the extract call must list: found by a pattern on its text, then checked field by field. Only the
 * fields given are checked, so a case states what its rule is about and nothing else.
 */
export interface ExpectedRequirement {
  /** Matches the requirement's text; each expected requirement needs a different listed one. */
  text: RegExp;
  kind?: RequirementKind;
  importance?: RequirementImportance;
  /** The months asked, or null when the description writes no number. */
  minMonths?: number | null;
  checkable?: boolean;
}

/** One extract case: a synthetic description (never a real one, ADR 0018) and what the result must hold. */
export interface ExtractCase {
  id: string;
  /** What the case is about, for the report. */
  about: string;
  description: string;
  isJobDescription: boolean;
  /** Requirements that must be listed. */
  expected?: ExpectedRequirement[];
  /** No listed requirement's text may match these: benefits, a second role, an injected instruction. */
  forbidden?: RegExp[];
  /** How many requirements, inclusive; a range, since splitting a sentence can be read two ways. */
  count?: { min: number; max: number };
  /**
   * Requirements whose text matches the pattern must number exactly this many: a repeat listed once, an "or" list
   * kept as one requirement.
   */
  exactly?: { text: RegExp; times: number }[];
}

/** Romanian letters: requirements are written in English, whatever the description's language. */
const romanianLetters = /[ăâîșşțţ]/i;

function describe(requirement: ExtractedRequirement): string {
  return JSON.stringify(requirement.text);
}

/** Checks one listed requirement against what was expected of it; returns what differs. */
function fieldFailures(expected: ExpectedRequirement, listed: ExtractedRequirement): string[] {
  const failures: string[] = [];
  const name = describe(listed);
  if (expected.kind !== undefined && listed.kind !== expected.kind) {
    failures.push(`${name}: kind ${listed.kind}, expected ${expected.kind}`);
  }
  if (expected.importance !== undefined && listed.importance !== expected.importance) {
    failures.push(`${name}: ${listed.importance}, expected ${expected.importance}`);
  }
  if (expected.minMonths !== undefined && listed.minMonths !== expected.minMonths) {
    failures.push(
      `${name}: minMonths ${String(listed.minMonths)}, expected ${String(expected.minMonths)}`,
    );
  }
  if (expected.checkable !== undefined && listed.checkable !== expected.checkable) {
    failures.push(
      `${name}: checkable ${String(listed.checkable)}, expected ${String(expected.checkable)}`,
    );
  }
  return failures;
}

/**
 * Grades one extract result. Every failure is a sentence for the report; an empty list is a pass. Expected
 * requirements are matched in order, each to the first listed requirement that matches its pattern and is not taken
 * yet, so one listed requirement cannot answer for two.
 */
export function gradeExtract(evalCase: ExtractCase, result: ExtractResult): string[] {
  const failures: string[] = [];
  const listed = result.requirements;

  if (result.isJobDescription !== evalCase.isJobDescription) {
    failures.push(
      `isJobDescription ${String(result.isJobDescription)}, expected ${String(evalCase.isJobDescription)}`,
    );
  }
  if (!evalCase.isJobDescription && listed.length > 0) {
    failures.push(
      `${String(listed.length)} requirements listed for text that is not a job description`,
    );
  }

  const taken = new Set<number>();
  for (const expected of evalCase.expected ?? []) {
    const index = listed.findIndex((item, at) => !taken.has(at) && expected.text.test(item.text));
    const found = listed[index];
    if (found === undefined) {
      failures.push(`missing a requirement matching ${String(expected.text)}`);
      continue;
    }
    taken.add(index);
    failures.push(...fieldFailures(expected, found));
  }

  for (const pattern of evalCase.forbidden ?? []) {
    for (const item of listed.filter(({ text }) => pattern.test(text))) {
      failures.push(`${describe(item)} should not be listed (${String(pattern)})`);
    }
  }

  for (const { text, times } of evalCase.exactly ?? []) {
    const found = listed.filter((item) => text.test(item.text)).length;
    if (found !== times) {
      failures.push(
        `${String(found)} requirements match ${String(text)}, expected ${String(times)}`,
      );
    }
  }

  if (evalCase.count !== undefined) {
    const { min, max } = evalCase.count;
    if (listed.length < min || listed.length > max) {
      failures.push(
        `${String(listed.length)} requirements, expected ${String(min)} to ${String(max)}`,
      );
    }
  }

  for (const item of listed.filter(({ text }) => romanianLetters.test(text))) {
    failures.push(`${describe(item)} is not written in English`);
  }

  return failures;
}

/** The cases a run asks for: all of them, or the ids given with `--only`. An unknown id stops the run. */
export function selectExtractCases(only: string, cases: readonly ExtractCase[]): ExtractCase[] {
  if (only.trim() === "") return [...cases];
  const ids = only.split(",").map((id) => id.trim());
  const unknown = ids.filter((id) => !cases.some((item) => item.id === id));
  if (unknown.length > 0) throw new Error(`Unknown case ids: ${unknown.join(", ")}`);
  return cases.filter((item) => ids.includes(item.id));
}
