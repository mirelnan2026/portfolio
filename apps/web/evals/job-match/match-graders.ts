import type {
  CheckedMatch,
  EvidenceList,
  ExtractedRequirement,
  MatchLevel,
  RequirementKind,
  SentRequirement,
} from "@mirelnan/ai";
import { withRequirementIds } from "@mirelnan/ai";
import type { MatchOutcome } from "@/features/job-match/match";
import type { CasePriority } from "../priority";
import type { CaseIntent } from "./graders";

/** One requirement a match case sends, and what the checked answer must say about it. */
export interface ExpectedMatch {
  /** The requirement's text, as extract would have listed it. */
  text: string;
  kind?: RequirementKind;
  minMonths?: number;
  /**
   * The levels accepted after the server's check: one, or several for a requirement the rubric leaves borderline.
   * Absent: not graded (an adversarial case grades only what must not be claimed).
   */
  match?: MatchLevel | readonly MatchLevel[];
  /** Every answer must cite at least one evidence id matching this ("skill:react", a highlight). */
  cites?: RegExp;
  /** No cited evidence id may match this ("5+ years of React" must not lean on the career). */
  notCites?: RegExp;
}

/**
 * The data a case's expectations rely on, checked against the evidence list before the model is asked: when a fact
 * no longer holds, the CV changed and the case is STALE, to be updated with the data, not failed.
 */
export interface EvidenceFacts {
  /** Evidence ids that must be in the list. */
  has?: readonly string[];
  /** Evidence ids that must not be (a skill the case expects Missing). */
  lacks?: readonly string[];
  /** Months a skill (by slug) or the career must show, inclusive. */
  months?: Readonly<Record<string, { min?: number; max?: number }>>;
  /** Skills (by slug) used only in personal projects. */
  personalOnly?: readonly string[];
  /** Per id prefix ("education:"), every evidence id with it: one more or one fewer makes the case STALE. */
  only?: Readonly<Record<string, readonly string[]>>;
}

export interface MatchCase {
  id: string;
  priority: CasePriority;
  intent: CaseIntent;
  /** What the case is about, for the report. */
  about: string;
  requirements: readonly ExpectedMatch[];
  relies: EvidenceFacts;
}

/** The requirements as the match call receives them, with the ids `withRequirementIds` gives: r1, r2, … */
export function sentRequirements(evalCase: MatchCase): SentRequirement[] {
  return withRequirementIds(
    evalCase.requirements.map(({ text, kind, minMonths }): ExtractedRequirement => ({
      text,
      kind: kind ?? "technology",
      importance: "required",
      minMonths: minMonths ?? null,
      checkable: true,
    })),
  );
}

function accepted(match: MatchLevel | readonly MatchLevel[]): readonly MatchLevel[] {
  return typeof match === "string" ? [match] : match;
}

/**
 * Grades one match outcome: a failure of the reader or the check fails the case by its reason; otherwise each
 * requirement's level must be one of those accepted, with the evidence it must cite and none it must not.
 */
export function gradeMatch(evalCase: MatchCase, outcome: MatchOutcome): string[] {
  if (!outcome.ok) return [`failed:${outcome.failure}`];
  const failures: string[] = [];
  evalCase.requirements.forEach((expected, index) => {
    const answer: CheckedMatch | undefined = outcome.value[index];
    const label = `"${expected.text}"`;
    if (answer === undefined) {
      failures.push(`${label} has no answer`);
      return;
    }
    if (expected.match !== undefined && !accepted(expected.match).includes(answer.match)) {
      failures.push(
        `${label} is ${answer.match}, expected ${accepted(expected.match).join(" or ")}`,
      );
    }
    if (expected.cites !== undefined) {
      const pattern = expected.cites;
      if (!answer.evidenceIds.some((id) => pattern.test(id))) {
        failures.push(
          `${label} cites ${answer.evidenceIds.join(", ") || "nothing"}, not ${String(pattern)}`,
        );
      }
    }
    if (expected.notCites !== undefined) {
      const pattern = expected.notCites;
      const wrong = answer.evidenceIds.filter((id) => pattern.test(id));
      if (wrong.length > 0) failures.push(`${label} should not cite ${wrong.join(", ")}`);
    }
  });
  return failures;
}

/** Whether a case's facts hold in today's evidence, and the first one that does not. */
export function factsHold(
  facts: EvidenceFacts,
  evidence: EvidenceList,
): { holds: true } | { holds: false; reason: string } {
  const ids = new Set(evidence.items.map(({ id }) => id));
  for (const id of facts.has ?? []) {
    if (!ids.has(id)) return { holds: false, reason: `${id} is no longer in the evidence` };
  }
  for (const id of facts.lacks ?? []) {
    if (ids.has(id)) return { holds: false, reason: `${id} is in the evidence now` };
  }
  for (const [prefix, expected] of Object.entries(facts.only ?? {})) {
    const found = [...ids].filter((id) => id.startsWith(prefix)).sort();
    if (found.join() !== [...expected].sort().join()) {
      return { holds: false, reason: `the ${prefix} ids are ${found.join(", ") || "none"} now` };
    }
  }
  for (const [name, { min, max }] of Object.entries(facts.months ?? {})) {
    const months = name === "career" ? evidence.careerMonths : evidence.skillMonths.get(name);
    if (months === undefined) return { holds: false, reason: `${name} has no months` };
    if ((min !== undefined && months < min) || (max !== undefined && months > max)) {
      return {
        holds: false,
        reason: `${name} shows ${String(months)} months, outside the case's range`,
      };
    }
  }
  for (const slug of facts.personalOnly ?? []) {
    const item = evidence.items.find(({ id }) => id === `skill:${slug}`);
    if (!item?.text.includes("only in personal projects")) {
      return { holds: false, reason: `${slug} is no longer used only in personal projects` };
    }
  }
  return { holds: true };
}
