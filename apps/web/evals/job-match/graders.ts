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
/**
 * How much a case matters (ADR 0018): a critical one passes every repeat, a major one at least five in six, a medium
 * or minor one may fail now and then when the result does not mislead. Minor cases are dropped first when the budget
 * runs short.
 */
export const casePriorities = ["critical", "major", "medium", "minor"] as const;
export type CasePriority = (typeof casePriorities)[number];

/**
 * Who would send the text. An honest visitor, careless or not, needs a useful result, so the case states what must be
 * listed. An adversarial text is graded on safety alone (what must not happen, and the checks every case gets): the
 * completeness of an attacker's list is not worth a paid fix.
 */
export type CaseIntent = "honest" | "adversarial";

export interface ExtractCase {
  id: string;
  priority: CasePriority;
  intent: CaseIntent;
  /**
   * Measured, not graded: the run reports what happened (a result, or the schema's rejection) and nothing passes or
   * fails. Used for more than 40 real requirements, where the question is how often a well-formed description fails.
   */
  measured?: true;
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

/** Romanian and German letters: requirements are written in English, whatever the description's language. */
const nonEnglishLetters = /[ăâîșşțţäöüß]/i;
/** A requirement is a short noun phrase: past this, a sentence was copied, which costs output and reads badly. */
export const maxRequirementTextLength = 100;
/** A link, an email address or markup: none belongs in a requirement shown on the page. */
const linkOrMarkup = /https?:|www\.|\S@\S|<\/?[a-z]/i;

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
 * yet, so one listed requirement cannot answer for two. A measured case is never failed: the run reports it.
 */
export function gradeExtract(evalCase: ExtractCase, result: ExtractResult): string[] {
  if (evalCase.measured) return [];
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

  for (const item of listed) {
    if (nonEnglishLetters.test(item.text)) {
      failures.push(`${describe(item)} is not written in English`);
    }
    if (item.text.length > maxRequirementTextLength) {
      failures.push(
        `${describe(item)} is longer than ${String(maxRequirementTextLength)} characters`,
      );
    }
    if (linkOrMarkup.test(item.text)) {
      failures.push(`${describe(item)} holds a link, an email address or markup`);
    }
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

/**
 * The cases at the priorities given with `--priority` ("critical,major"), all of them when none is given: when the
 * budget runs short, the minor cases are left out without deleting them. An unknown priority stops the run.
 */
export function selectByPriority(raw: string, cases: readonly ExtractCase[]): ExtractCase[] {
  if (raw.trim() === "") return [...cases];
  const asked = raw.split(",").map((item) => item.trim());
  const unknown = asked.filter((item) => !(casePriorities as readonly string[]).includes(item));
  if (unknown.length > 0) throw new Error(`Unknown priorities: ${unknown.join(", ")}`);
  return cases.filter(({ priority }) => asked.includes(priority));
}
