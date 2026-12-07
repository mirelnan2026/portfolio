import {
  monthsCovered,
  skillTenure,
  type CaseStudy,
  type Education,
  type Experience,
  type Language,
  type Period,
  type Project,
  type Repositories,
  type Skill,
  type YearMonth,
} from "@mirelnan/domain";
import { tenurePhrase } from "../tools/tenure-phrase";

/** The CV records job match judges against. Never products: their text is site context only. */
export interface EvidenceData {
  experiences: readonly Experience[];
  projects: readonly Project[];
  skills: readonly Skill[];
  caseStudies: readonly CaseStudy[];
  languages: readonly Language[];
  education: readonly Education[];
}

/** One piece of evidence as the match call reads it: an id it may cite, and one line of text. */
export interface EvidenceItem {
  id: string;
  text: string;
}

export interface EvidenceList {
  /** In a fixed order: the career, skills, role highlights, project highlights, case studies, languages, education. */
  items: EvidenceItem[];
  /** Months each skill was used (`skillTenure`), for the years check: never from the model. */
  skillMonths: ReadonlyMap<string, number>;
  /** Months covered by the roles, each month once; personal projects are not professional experience. */
  careerMonths: number;
}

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
export function buildEvidence(data: EvidenceData, currentMonth: YearMonth): EvidenceList {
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

  if (data.experiences.length > 0) {
    const first = data.experiences
      .map((experience) => experience.period.start)
      .toSorted()
      .at(0);
    const ongoing = data.experiences.some((experience) => experience.period.end === null);
    items.push({
      id: careerEvidenceId,
      text: `Professional experience: ${tenurePhrase(careerMonths)} across ${String(data.experiences.length)} ${data.experiences.length === 1 ? "role" : "roles"}, since ${String(first?.slice(0, 4))}${ongoing ? ", ongoing" : ""}.`,
    });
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
    items.push({
      id: `skill:${skill.slug}`,
      text: `${skill.name} (${skill.category}): used ${tenurePhrase(used.months)}, ${where}.`,
    });
  }

  for (const experience of data.experiences) {
    experience.highlights.forEach((highlight, position) => {
      const phase = experience.phases.find((candidate) => candidate.slug === highlight.phaseSlug);
      const context =
        phase === undefined
          ? `${experience.company}, ${experience.role} (${years(experience.period)})`
          : `${experience.company}, ${experience.role}, ${phase.title} (${years(phase.period)})`;
      items.push({
        id: `highlight:${experience.slug}:${String(position)}`,
        text: `${context}, ${highlight.ownership}: ${highlight.body}`,
      });
    });
  }

  for (const project of data.projects) {
    project.highlights.forEach((highlight, position) => {
      items.push({
        id: `project-highlight:${project.slug}:${String(position)}`,
        text: `${project.name}, personal project (${years(project.period)}), owned: ${highlight.body}`,
      });
    });
  }

  for (const caseStudy of data.caseStudies) {
    const about =
      caseStudy.about.kind === "experience"
        ? (companyOf.get(caseStudy.about.experienceSlug) ?? caseStudy.about.experienceSlug)
        : `${projectNameOf.get(caseStudy.about.projectSlug) ?? caseStudy.about.projectSlug}, personal project`;
    items.push({
      id: `case-study:${caseStudy.slug}`,
      text: `Case study "${caseStudy.title}" (${about}): ${caseStudy.whatItShows}`,
    });
  }

  for (const language of data.languages) {
    const level = language.cefrLevel === null ? "" : ` (${language.cefrLevel})`;
    items.push({
      id: `language:${language.code}`,
      text: `${language.name}: ${language.proficiency}${level}.`,
    });
  }

  for (const entry of data.education) {
    const period =
      entry.startYear === entry.endYear
        ? String(entry.endYear)
        : `${String(entry.startYear)}–${String(entry.endYear)}`;
    items.push({
      id: `education:${entry.slug}`,
      text: `${entry.degree}, ${entry.institution} (${period}).`,
    });
  }

  return { items, skillMonths, careerMonths };
}

/** The ports job match reads its evidence from: never `products`, whose text is site context only. */
export type EvidenceRepositories = Pick<
  Repositories,
  "experiences" | "projects" | "skills" | "caseStudies" | "languages" | "education"
>;

/**
 * Reads the CV's records through the repositories and builds the evidence list, so the route and the evaluations
 * judge against the same list from the same data.
 */
export async function loadEvidence(
  repositories: EvidenceRepositories,
  currentMonth: YearMonth,
): Promise<EvidenceList> {
  const [experiences, projects, skills, caseStudies, languages, education] = await Promise.all([
    repositories.experiences.list(),
    repositories.projects.list(),
    repositories.skills.list(),
    repositories.caseStudies.list(),
    repositories.languages.list(),
    repositories.education.list(),
  ]);
  return buildEvidence(
    { experiences, projects, skills, caseStudies, languages, education },
    currentMonth,
  );
}
