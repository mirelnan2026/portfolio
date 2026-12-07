import { fail, ok, type Result } from "@mirelnan/domain";
import { careerEvidenceId, type EvidenceList } from "./evidence";
import type { ExtractedRequirement, MatchLevel, MatchResult } from "./schemas";

/** A checkable requirement as the match call receives it, with the id it must answer with. */
export interface SentRequirement {
  id: string;
  requirement: ExtractedRequirement;
}

/** The years check's result, for the table and the summary; null when the requirement asks for no duration. */
export interface YearsCheck {
  /** Months the description asks for. */
  asked: number;
  /**
   * The most months a cited skill shows (or the career, when no skill is cited and the requirement is not a
   * technology); null when nothing cited shows a duration.
   */
  shown: number | null;
}

export interface CheckedMatch {
  requirementId: string;
  match: MatchLevel;
  evidenceIds: string[];
  years: YearsCheck | null;
}

export type MatchCheckFailure =
  | "unknown-requirement"
  | "repeated-requirement"
  | "unanswered-requirement"
  | "unknown-evidence"
  | "match-without-evidence"
  | "missing-with-evidence";

/** The checked matches, in the order of the requirements sent, or why the result was rejected whole. */
export type MatchCheck = Result<CheckedMatch[], MatchCheckFailure>;

/** Gives the checkable requirements the ids the match call answers with: "r1", "r2", … in the description's order. */
export function withRequirementIds(
  requirements: readonly ExtractedRequirement[],
): SentRequirement[] {
  return requirements.map((requirement, index) => ({ id: `r${String(index + 1)}`, requirement }));
}

const skillPrefix = "skill:";

/**
 * The years check (ADR 0018): a Strong match on a requirement with a duration stays Strong only when a cited skill
 * was used at least that long, or, when no skill is cited, the career; otherwise it becomes Partial. A technology's
 * duration is never met by the career (owner decision, 2026-12-06): "10+ years of TypeScript" answered with the
 * career's 17 years would claim seven years the CV does not show. It only ever lowers a match: the code applies the
 * page's rule for years, it never upgrades the model's judgement.
 */
function checkYears(
  match: MatchLevel,
  evidenceIds: readonly string[],
  requirement: ExtractedRequirement & { minMonths: number },
  evidence: EvidenceList,
): { match: MatchLevel; years: YearsCheck } {
  const asked = requirement.minMonths;
  const skillMonths = evidenceIds
    .filter((id) => id.startsWith(skillPrefix))
    .map((id) => evidence.skillMonths.get(id.slice(skillPrefix.length)) ?? 0);
  const shown =
    skillMonths.length > 0
      ? Math.max(...skillMonths)
      : requirement.kind !== "technology" && evidenceIds.includes(careerEvidenceId)
        ? evidence.careerMonths
        : null;
  const reached = shown !== null && shown >= asked;
  return {
    match: match === "strong" && !reached ? "partial" : match,
    years: { asked, shown },
  };
}

/**
 * Checks the match call's result against what was sent (ADR 0018): every requirement answered exactly once and no
 * other, every evidence id one the list holds, Strong and Partial with evidence and Missing without. A result that
 * fails is rejected whole, never corrected; one that passes gets the years check. The order of the answers is the
 * order of the requirements sent.
 */
export function checkMatch(
  sent: readonly SentRequirement[],
  evidence: EvidenceList,
  result: MatchResult,
): MatchCheck {
  const requirementOf = new Map(sent.map(({ id, requirement }) => [id, requirement]));
  const knownEvidence = new Set(evidence.items.map(({ id }) => id));
  const answered = new Map<string, CheckedMatch>();

  for (const answer of result.matches) {
    const requirement = requirementOf.get(answer.requirementId);
    if (requirement === undefined) return fail("unknown-requirement");
    if (answered.has(answer.requirementId)) return fail("repeated-requirement");

    // The same id twice says nothing more: keep it once, in the order first cited.
    const evidenceIds = [...new Set(answer.evidenceIds)];
    if (evidenceIds.some((id) => !knownEvidence.has(id))) {
      return fail("unknown-evidence");
    }
    if (answer.match === "missing" && evidenceIds.length > 0) {
      return fail("missing-with-evidence");
    }
    if (answer.match !== "missing" && evidenceIds.length === 0) {
      return fail("match-without-evidence");
    }

    const { match, years } =
      requirement.minMonths === null
        ? { match: answer.match, years: null }
        : checkYears(
            answer.match,
            evidenceIds,
            { ...requirement, minMonths: requirement.minMonths },
            evidence,
          );
    answered.set(answer.requirementId, {
      requirementId: answer.requirementId,
      match,
      evidenceIds,
      years,
    });
  }

  const matches: CheckedMatch[] = [];
  for (const { id } of sent) {
    const match = answered.get(id);
    if (match === undefined) return fail("unanswered-requirement");
    matches.push(match);
  }
  return ok(matches);
}
