import {
  monthsCovered,
  type Ownership,
  skillTenure,
  type CaseStudy,
  type Degree,
  degreeShown,
  type Education,
  type Experience,
  type Industry,
  type Language,
  languageLevelShown,
  type LanguageLevel,
  type Period,
  type Project,
  type Repositories,
  type Skill,
  type YearMonth,
} from "@mirelnan/domain";
import { fluentLevels } from "../shared/fluent-levels";
import { tenurePhrase } from "../shared/tenure-phrase";

/** The CV records job match judges against. Never products: their text is site context only. */
export interface EvidenceData {
  experiences: readonly Experience[];
  projects: readonly Project[];
  skills: readonly Skill[];
  caseStudies: readonly CaseStudy[];
  languages: readonly Language[];
  education: readonly Education[];
  /** Read only to name a phase's industry. */
  industries: readonly Industry[];
}

/** One piece of evidence as the match call reads it: an id it may cite, and one line of text. */
export interface EvidenceItem {
  id: string;
  text: string;
}

export interface EvidenceList {
  /**
   * In a fixed order: the career, skills, role highlights, the roles' phases, project highlights, case studies,
   * languages, education.
   */
  items: EvidenceItem[];
  /** Months each skill was used (`skillTenure`), for the years check: never from the model. */
  skillMonths: ReadonlyMap<string, number>;
  /** Months covered by the roles, each month once; personal projects are not professional experience. */
  careerMonths: number;
  /**
   * The level the CV shows for each of its languages, by code (`languageLevelShown`: the CEFR level, native, or null
   * when the CV gives neither), for the language check: never from the model.
   */
  languageLevels: ReadonlyMap<string, LanguageLevel | null>;
  /**
   * The level and field of each of the CV's degrees, by slug (`degreeShown`, read from the degree's name; null when
   * the lists cannot read it), for the degree check: never from the model.
   */
  degrees: ReadonlyMap<string, Degree | null>;
}

/**
 * What the page shows for a piece of evidence, built from the data, never from the model (ADR 0018): the record's own
 * words as its label, where and when it comes from, and, for a role's highlight only, whether it was owned or
 * contributed. The page adds the link (`/#experience-…`), which depends on its anchors.
 */
export interface EvidenceView {
  label: string;
  /** "JWP Connatix · Content management suite · 2023–2024", "4 years", "Native speaker"; null when nothing adds. */
  context: string | null;
  /** Only a role's highlight has one; a personal project's highlight carries none, as on the page. */
  ownership: Ownership | null;
}

/** The evidence list, and what the page shows for each of its ids (the same ids, built in the same pass). */
export type BuiltEvidence = EvidenceList & { views: ReadonlyMap<string, EvidenceView> };

/** The id of the career record: the experience asked in general ("3+ years in software development"). */
export const careerEvidenceId = "career";

/** "2023–2024", "2026", or "2025–present" for an ongoing period. */
function years({ start, end }: Period): string {
  const from = start.slice(0, 4);
  if (end === null) return `${from}–present`;
  const to = end.slice(0, 4);
  return from === to ? from : `${from}–${to}`;
}

function listed(names: readonly string[]): string {
  return names.join(", ");
}

/**
 * Builds the evidence list job match's second call reads (ADR 0018), with ids made here, never by the model: the
 * server later accepts only these ids, and the page builds every link and ownership label from the data they point
 * to. Each line says what the match rubric needs: how long a skill was used and whether only in personal projects,
 * and whether a highlight was owned or contributed.
 */
export function buildEvidence(data: EvidenceData, currentMonth: YearMonth): BuiltEvidence {
  const companyOf = new Map(
    data.experiences.map((experience) => [experience.slug, experience.company]),
  );
  const projectNameOf = new Map(data.projects.map((project) => [project.slug, project.name]));
  const tenure = skillTenure(data.experiences, data.projects, currentMonth);
  const careerMonths = monthsCovered(
    data.experiences.map((experience) => experience.period),
    currentMonth,
  );

  const items: EvidenceItem[] = [];
  const views = new Map<string, EvidenceView>();
  /** One record: the line the model reads and what the page shows, under the same id. */
  const add = (id: string, text: string, view: EvidenceView) => {
    items.push({ id, text });
    views.set(id, view);
  };

  if (data.experiences.length > 0) {
    const first = data.experiences
      .map((experience) => experience.period.start)
      .toSorted()
      .at(0);
    const ongoing = data.experiences.some((experience) => experience.period.end === null);
    add(
      careerEvidenceId,
      `Professional experience: ${tenurePhrase(careerMonths)} across ${String(data.experiences.length)} ${data.experiences.length === 1 ? "role" : "roles"}, since ${String(first?.slice(0, 4))}${ongoing ? ", ongoing" : ""}.`,
      { label: "Professional experience", context: tenurePhrase(careerMonths), ownership: null },
    );
  }

  const skillMonths = new Map<string, number>();
  for (const skill of data.skills) {
    const used = tenure.get(skill.slug);
    // A skill no role or project uses has no evidence (cv-data's tests forbid one anyway).
    if (used === undefined) continue;
    skillMonths.set(skill.slug, used.months);
    const roles = used.experienceSlugs.map((slug) => companyOf.get(slug) ?? slug);
    const projects = used.projectSlugs.map((slug) => projectNameOf.get(slug) ?? slug);
    const where =
      roles.length === 0
        ? `only in personal projects: ${listed(projects)}`
        : `in roles at ${listed(roles)}${projects.length > 0 ? `; in personal projects: ${listed(projects)}` : ""}`;
    add(
      `skill:${skill.slug}`,
      `${skill.name} (${skill.category}): used ${tenurePhrase(used.months)}, ${where}.`,
      {
        label: skill.name,
        context:
          roles.length === 0
            ? `${tenurePhrase(used.months)} · personal projects only`
            : tenurePhrase(used.months),
        ownership: null,
      },
    );
  }

  for (const experience of data.experiences) {
    experience.highlights.forEach((highlight, position) => {
      const phase = experience.phases.find((candidate) => candidate.slug === highlight.phaseSlug);
      const context =
        phase === undefined
          ? `${experience.company}, ${experience.role} (${years(experience.period)})`
          : `${experience.company}, ${experience.role}, ${phase.title} (${years(phase.period)})`;
      add(
        `highlight:${experience.slug}:${String(position)}`,
        `${context}, ${highlight.ownership}: ${highlight.body}`,
        {
          label: highlight.body,
          context:
            phase === undefined
              ? `${experience.company} · ${years(experience.period)}`
              : `${experience.company} · ${phase.title} · ${years(phase.period)}`,
          ownership: highlight.ownership,
        },
      );
    });
  }

  // A phase says what no highlight does: the industry it was in. Without it, "video platform products" rested on a
  // phase's title (2026-12-11). Its industry alone, never its summary: with the summary the model read the whole CV
  // more generously (a decided Partial and "GitHub Actions" came back Strong or Partial in a full run). It carries no
  // ownership.
  const industryOf = new Map(data.industries.map((industry) => [industry.slug, industry.name]));
  for (const experience of data.experiences) {
    for (const phase of experience.phases) {
      const industry = industryOf.get(phase.industrySlug) ?? phase.industrySlug;
      add(
        `phase:${experience.slug}:${phase.slug}`,
        `${experience.company}, ${experience.role}, ${phase.title} (${years(phase.period)}), industry: ${industry}.`,
        {
          label: phase.title,
          context: `${experience.company} · ${industry} · ${years(phase.period)}`,
          ownership: null,
        },
      );
    }
  }

  for (const project of data.projects) {
    project.highlights.forEach((highlight, position) => {
      add(
        `project-highlight:${project.slug}:${String(position)}`,
        `${project.name}, personal project (${years(project.period)}), owned: ${highlight.body}`,
        {
          label: highlight.body,
          context: `${project.name} · Personal project · ${years(project.period)}`,
          ownership: null,
        },
      );
    });
  }

  for (const caseStudy of data.caseStudies) {
    const about =
      caseStudy.about.kind === "experience"
        ? (companyOf.get(caseStudy.about.experienceSlug) ?? caseStudy.about.experienceSlug)
        : `${projectNameOf.get(caseStudy.about.projectSlug) ?? caseStudy.about.projectSlug}, personal project`;
    add(
      `case-study:${caseStudy.slug}`,
      `Case study "${caseStudy.title}" (${about}): ${caseStudy.whatItShows}`,
      {
        label: caseStudy.title,
        context:
          caseStudy.about.kind === "experience"
            ? `Case study · ${about}`
            : `Case study · ${projectNameOf.get(caseStudy.about.projectSlug) ?? caseStudy.about.projectSlug} · Personal project`,
        ownership: null,
      },
    );
  }

  // The model reads the CEFR level alone when there is one: "Professional working proficiency" is below "fluent" on
  // the scale it comes from, and against the rule "fluent asked, C1 shown, is strong" it tipped "Fluent English" to
  // Partial whenever the prompt changed (2026-12-11). C1 and C2 also say "fluent", the word most descriptions use,
  // as the prompt already reads them (owner decision, 2026-12-11). The page keeps the CV's words (context).
  for (const language of data.languages) {
    const level = language.cefrLevel === null ? "" : ` (${language.cefrLevel})`;
    const text =
      language.cefrLevel === null
        ? language.proficiency
        : fluentLevels.has(language.cefrLevel)
          ? `${language.cefrLevel} (fluent)`
          : language.cefrLevel;
    add(`language:${language.code}`, `${language.name}: ${text}.`, {
      label: language.name,
      context: `${language.proficiency}${level}`,
      ownership: null,
    });
  }

  for (const entry of data.education) {
    const period =
      entry.startYear === entry.endYear
        ? String(entry.endYear)
        : `${String(entry.startYear)}–${String(entry.endYear)}`;
    add(`education:${entry.slug}`, `${entry.degree}, ${entry.institution} (${period}).`, {
      label: entry.degree,
      context: `${entry.institution} · ${period}`,
      ownership: null,
    });
  }

  const languageLevels = new Map(
    data.languages.map((language) => [language.code, languageLevelShown(language)]),
  );

  const degrees = new Map(data.education.map((entry) => [entry.slug, degreeShown(entry.degree)]));

  return { items, skillMonths, careerMonths, languageLevels, degrees, views };
}

/** The ports job match reads its evidence from: never `products`, whose text is site context only. */
export type EvidenceRepositories = Pick<
  Repositories,
  "experiences" | "projects" | "skills" | "caseStudies" | "languages" | "education" | "industries"
>;

/**
 * Reads the CV's records through the repositories and builds the evidence list, so the route and the evaluations
 * judge against the same list from the same data.
 */
export async function loadEvidence(
  repositories: EvidenceRepositories,
  currentMonth: YearMonth,
): Promise<BuiltEvidence> {
  const [experiences, projects, skills, caseStudies, languages, education, industries] =
    await Promise.all([
      repositories.experiences.list(),
      repositories.projects.list(),
      repositories.skills.list(),
      repositories.caseStudies.list(),
      repositories.languages.list(),
      repositories.education.list(),
      repositories.industries.list(),
    ]);
  return buildEvidence(
    { experiences, projects, skills, caseStudies, languages, education, industries },
    currentMonth,
  );
}
