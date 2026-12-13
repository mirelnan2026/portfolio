import {
  degreeAsked,
  degreeMatch,
  fail,
  languageAsked,
  meetsLanguageLevel,
  ok,
  technologiesIn,
  type NamedSkill,
  type Result,
  type TechnologyHit,
} from "@mirelnan/domain";
import { careerEvidenceId, type EvidenceList } from "./evidence";
import {
  jobMatchLimits,
  type ExtractedRequirement,
  type MatchLevel,
  type MatchResult,
} from "./schemas";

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
  /**
   * The technologies the requirement asks that the CV does not name, when the related skills raised a Missing to
   * Partial ("Vue.js": the row's skills are similar to it); empty otherwise.
   */
  similarTo: string[];
  /**
   * The code's rules that changed the model's level or evidence on this row, in the order they ran; empty when the
   * model's answer stands. For the counters and the debug data, never shown as such.
   */
  rules: MatchRule[];
  /** The CV skills a technology or a practice names, by slug (by name or another of its names); empty otherwise. */
  namedSkills: string[];
  /**
   * A Missing technology or practice that names nothing the lists know: a tool the owner may add to them. Only the
   * flag: its name is the visitor's text. Never on a Strong or Partial row, where a family word ("SQL data stores")
   * found its evidence anyway (owner decision, 2026-12-13).
   */
  unlisted: boolean;
}

/** The code's rules that may change the model's answer (ADR 0018), as the counters name them. */
export const matchRules = [
  "one-kind",
  "language",
  "degree",
  "related",
  "alias",
  "named-skill",
  "years",
] as const;

export type MatchRule = (typeof matchRules)[number];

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
 * Evidence that shows only one kind of requirement (owner decision, 2026-12-13; ADR 0018): a degree answers an
 * education requirement and a language level a language one, never anything else. "Experience in fintech" citing a
 * finance degree claims an industry the CV does not show, since a degree is not experience.
 */
const evidenceOfOneKind: readonly { prefix: string; kind: ExtractedRequirement["kind"] }[] = [
  { prefix: "education:", kind: "education" },
  { prefix: "language:", kind: "language" },
];

/**
 * Drops the evidence the requirement's kind cannot use (`evidenceOfOneKind`). A Strong or Partial left with nothing
 * becomes Missing: what it rested on does not show the requirement, so the row says "Not in the CV." rather than the
 * whole result being rejected. It only ever lowers a match, and keeps the rest of the evidence and the model's level.
 */
function withoutOtherKindsEvidence(
  match: MatchLevel,
  evidenceIds: readonly string[],
  kind: ExtractedRequirement["kind"],
): { match: MatchLevel; evidenceIds: string[] } {
  const kept = evidenceIds.filter((id) =>
    evidenceOfOneKind.every((only) => !id.startsWith(only.prefix) || only.kind === kind),
  );
  return { match: kept.length === 0 ? "missing" : match, evidenceIds: kept };
}

/**
 * The language check (owner decision, 2026-12-13; ADR 0018): a language requirement is judged by code when it names
 * one language the owner's list knows (`languageAsked`). The CV's language at the level asked or above is Strong, at
 * any lower level Partial (the same thing at a lower level, 2026-12-11), and a language the CV does not have Missing;
 * no level asked means any level. It cites the language alone and replaces the model's answer in either direction,
 * since comparing two levels needs no judgement. Null, so the model's answer stays, for any other kind, a text naming
 * no language or several, and a language whose level the CV does not give.
 */
function checkLanguage(
  requirement: ExtractedRequirement,
  evidence: EvidenceList,
  knownEvidence: ReadonlySet<string>,
): { match: MatchLevel; evidenceIds: string[] } | null {
  if (requirement.kind !== "language") return null;
  const asked = languageAsked(requirement.text);
  if (asked === null) return null;
  const id = `language:${asked.code}`;
  if (!evidence.languageLevels.has(asked.code) || !knownEvidence.has(id)) {
    return { match: "missing", evidenceIds: [] };
  }
  if (asked.level === null) return { match: "strong", evidenceIds: [id] };
  const shown = evidence.languageLevels.get(asked.code) ?? null;
  if (shown === null) return null;
  return {
    match: meetsLanguageLevel(shown, asked.level) ? "strong" : "partial",
    evidenceIds: [id],
  };
}

/**
 * The degree check (owner decision, 2026-12-13; ADR 0018): an education requirement is judged by code when it names
 * a degree the owner's lists can read (`degreeAsked`). A degree of the CV in a field asked (finance, banking and
 * economics are one; another field is another thing) at the level asked or above is Strong, at a lower level Partial,
 * and none in a field asked Missing; no field asked means any. It cites the degree that answers best and replaces the
 * model's answer in either direction. Null, so the model's answer stays, for any other kind, a certification, an
 * alternative such as equivalent experience, a field the lists do not know, and a CV degree they cannot read.
 */
function checkDegree(
  requirement: ExtractedRequirement,
  evidence: EvidenceList,
  knownEvidence: ReadonlySet<string>,
): { match: MatchLevel; evidenceIds: string[] } | null {
  if (requirement.kind !== "education") return null;
  const asked = degreeAsked(requirement.text);
  if (asked === null) return null;
  const answers: { id: string; match: MatchLevel }[] = [];
  for (const [slug, shown] of evidence.degrees) {
    if (shown === null) return null;
    answers.push({ id: `education:${slug}`, match: degreeMatch(shown, asked) });
  }
  const best =
    answers.find(({ match }) => match === "strong") ??
    answers.find(({ match }) => match === "partial");
  return best === undefined || !knownEvidence.has(best.id)
    ? { match: "missing", evidenceIds: [] }
    : { match: best.match, evidenceIds: [best.id] };
}

/** The requirement kinds the related skills apply to: a tool or a way of working, never leading, a domain or the rest. */
const relatedKinds: ReadonlySet<ExtractedRequirement["kind"]> = new Set(["technology", "practice"]);

/**
 * A skill's name from its evidence line, "<name> (<category>): used …". String searches, not a regular expression with
 * a greedy group (CodeQL flags those as polynomial on repeated input).
 */
function skillName(text: string): string | undefined {
  const end = text.indexOf("): used ");
  const open = end < 0 ? -1 : text.lastIndexOf(" (", end);
  if (open <= 0 || !/^[a-z-]+$/.test(text.slice(open + 2, end))) return undefined;
  return text.slice(0, open);
}

/**
 * The CV skills the evidence lists, read from their lines ("React.js (frontend): used …"): the names the related
 * skills are matched against, the same in a saved evaluation record as in a live analysis. Exported for its tests.
 */
export function skillsOf(evidence: Pick<EvidenceList, "items">): NamedSkill[] {
  return evidence.items.flatMap(({ id, text }) => {
    if (!id.startsWith(skillPrefix)) return [];
    const name = skillName(text);
    return name === undefined ? [] : [{ slug: id.slice(skillPrefix.length), name }];
  });
}

/** The evidence ids of the CV skills behind some technologies, each once, at most as many as a row may cite. */
function skillIdsOf(hits: readonly TechnologyHit[], knownEvidence: ReadonlySet<string>): string[] {
  return [...new Set(hits.flatMap((hit) => hit.skills.map(({ slug }) => `${skillPrefix}${slug}`)))]
    .filter((id) => knownEvidence.has(id))
    .slice(0, jobMatchLimits.maxEvidencePerRequirement);
}

/**
 * The CV skills a requirement names (ADR 0018, 2026-12-12 named-skill amendment), when the model found it shown:
 * "2+ years of experience with LLMs" names Large Language Models, through "LLMs". They are cited first, and a duration
 * is checked against them alone, so another skill the model cited (AI-Driven Development, with more years) cannot
 * carry the years. Null when the model answered Missing (this never raises), for a kind the related skills skip, and
 * when the requirement names nothing in the CV or also a technology the CV lacks ("LLMs and Python" stays the
 * model's).
 */
function namedSkills(
  match: MatchLevel,
  requirement: ExtractedRequirement,
  skills: readonly NamedSkill[],
  knownEvidence: ReadonlySet<string>,
): string[] | null {
  if (match === "missing" || !relatedKinds.has(requirement.kind)) return null;
  const hits = technologiesIn(requirement.text, skills);
  if (hits.length === 0 || hits.some(({ kind }) => kind === "related" || kind === "missing")) {
    return null;
  }
  const ids = skillIdsOf(hits, knownEvidence);
  return ids.length === 0 ? null : ids;
}

/**
 * The related skills (owner decision, 2026-12-12; ADR 0018): a Missing on a technology or a practice the CV does not
 * name, but whose job a CV skill does, becomes Partial and cites those skills ("Vue.js" with React.js and Angular); a
 * Missing on another name for a CV skill ("React Query") becomes Strong. Only from the owner's lists, never the
 * model's judgement of what is similar, and only when every technology the requirement names is in them: a CV skill
 * named there was the model's to judge, and one with no equivalent ("Vue and Docker") keeps it Missing. It never
 * lowers a match, and never touches one the model did not answer Missing.
 */
function checkRelated(
  match: MatchLevel,
  requirement: ExtractedRequirement,
  skills: readonly NamedSkill[],
  knownEvidence: ReadonlySet<string>,
): { match: MatchLevel; evidenceIds: string[]; similarTo: string[] } | null {
  if (match !== "missing" || !relatedKinds.has(requirement.kind)) return null;
  const hits = technologiesIn(requirement.text, skills);
  if (hits.length === 0 || hits.some(({ kind }) => kind === "skill" || kind === "missing")) {
    return null;
  }
  const evidenceIds = skillIdsOf(hits, knownEvidence);
  if (evidenceIds.length === 0) return null;
  const similarTo = hits.filter(({ kind }) => kind === "related").map(({ name }) => name);
  return { match: similarTo.length > 0 ? "partial" : "strong", evidenceIds, similarTo };
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

/**
 * Checks the match call's result against what was sent (ADR 0018): every requirement answered exactly once and no
 * other, every evidence id one the list holds, Strong and Partial with evidence and Missing without. A result that
 * fails is rejected whole, never corrected; one that passes loses the evidence its kind cannot use, then gets the language and degree checks, the related skills or the named skills, then the years
 * check. The order
 * of the answers is the order of the requirements sent.
 */
export function checkMatch(
  sent: readonly SentRequirement[],
  evidence: EvidenceList,
  result: MatchResult,
): MatchCheck {
  const requirementOf = new Map(sent.map(({ id, requirement }) => [id, requirement]));
  const knownEvidence = new Set(evidence.items.map(({ id }) => id));
  const answered = new Map<string, CheckedMatch>();
  const skills = skillsOf(evidence);

  for (const answer of result.matches) {
    const requirement = requirementOf.get(answer.requirementId);
    if (requirement === undefined) return fail("unknown-requirement");
    if (answered.has(answer.requirementId)) return fail("repeated-requirement");

    // The same id twice says nothing more: keep it once, in the order first cited.
    const citedIds = [...new Set(answer.evidenceIds)];
    if (citedIds.some((id) => !knownEvidence.has(id))) {
      return fail("unknown-evidence");
    }
    if (answer.match === "missing" && citedIds.length > 0) {
      return fail("missing-with-evidence");
    }
    if (answer.match !== "missing" && citedIds.length === 0) {
      return fail("match-without-evidence");
    }

    // First, as the rules after it read the evidence: a degree or a language level cited for another kind is dropped.
    const { match: cited, evidenceIds } = withoutOtherKindsEvidence(
      answer.match,
      citedIds,
      requirement.kind,
    );
    // A language or a degree is the code's to judge; the related and named skills never apply to either.
    const language = checkLanguage(requirement, evidence, knownEvidence);
    const degree = language === null ? checkDegree(requirement, evidence, knownEvidence) : null;
    const byCode = language ?? degree;
    const related = checkRelated(cited, requirement, skills, knownEvidence);
    const named = related === null ? namedSkills(cited, requirement, skills, knownEvidence) : null;
    const raised = (byCode === null ? null : { ...byCode, similarTo: [] }) ??
      related ?? {
        match: cited,
        evidenceIds:
          named === null
            ? evidenceIds
            : [...new Set([...named, ...evidenceIds])].slice(
                0,
                jobMatchLimits.maxEvidencePerRequirement,
              ),
        similarTo: [],
      };
    // The years check runs after: "3 years of Vue" raised to Partial stays Partial, a raised Strong ("3 years of
    // React Query") keeps it only if the skill's own years reach the ask, and a named skill's years are the only ones
    // that count.
    const { match, years } =
      requirement.minMonths === null
        ? { match: raised.match, years: null }
        : checkYears(
            raised.match,
            named ?? raised.evidenceIds,
            { ...requirement, minMonths: requirement.minMonths },
            evidence,
          );
    const changed = (next: { match: MatchLevel; evidenceIds: readonly string[] }) =>
      next.match !== cited || !sameIds(next.evidenceIds, evidenceIds);
    const rules: MatchRule[] = [];
    if (evidenceIds.length < citedIds.length) rules.push("one-kind");
    if (language !== null && changed(language)) rules.push("language");
    if (degree !== null && changed(degree)) rules.push("degree");
    if (related !== null) rules.push(related.similarTo.length > 0 ? "related" : "alias");
    if (named !== null && changed(raised)) rules.push("named-skill");
    if (match !== raised.match) rules.push("years");
    const hits = relatedKinds.has(requirement.kind) ? technologiesIn(requirement.text, skills) : [];
    answered.set(answer.requirementId, {
      requirementId: answer.requirementId,
      match,
      evidenceIds: raised.evidenceIds,
      years,
      similarTo: raised.similarTo,
      rules,
      namedSkills: [
        ...new Set(
          hits
            .filter(({ kind }) => kind === "skill" || kind === "alias")
            .flatMap(({ skills: named }) => named.map(({ slug }) => slug)),
        ),
      ],
      unlisted: match === "missing" && relatedKinds.has(requirement.kind) && hits.length === 0,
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
