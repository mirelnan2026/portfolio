/** One successful tool call of the turn: the tool's name and the data it returned. */
export interface ToolOutput {
  name: string;
  data: unknown;
}

/** The names a chip is matched on and labelled with, from the repositories (the tools do not always return them). */
export interface SourceCatalog {
  experiences: readonly { slug: string; company: string; role: string }[];
  skills: readonly { slug: string; name: string }[];
  caseStudies: readonly { slug: string; title: string }[];
}

/** Chips under one answer: more would bury the answer under its sources. */
const maxSources = 4;

type Fields = Record<string, unknown>;

const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const listOf = (data: unknown): Fields[] => (Array.isArray(data) ? data.filter(isFields) : []);

const text = (record: Fields, key: string): string | null => {
  const value = record[key];
  return typeof value === "string" && value !== "" ? value : null;
};

/** What the turn's tools returned, by kind: named records need their name in the answer, read ones do not. */
interface Returned {
  experiences: Set<string>;
  skillNames: Set<string>;
  skillSlugs: Set<string>;
  caseStudies: Set<string>;
  readCaseStudies: string[];
  workflow: boolean;
}

function returnedBy(outputs: readonly ToolOutput[]): Returned {
  const returned: Returned = {
    experiences: new Set(),
    skillNames: new Set(),
    skillSlugs: new Set(),
    caseStudies: new Set(),
    readCaseStudies: [],
    workflow: false,
  };
  const add = (set: Set<string>, value: string | null) => {
    if (value !== null) set.add(value);
  };
  for (const { name, data } of outputs) {
    switch (name) {
      case "list_experiences":
        for (const item of listOf(data)) add(returned.experiences, text(item, "slug"));
        break;
      case "get_experience":
        if (isFields(data)) {
          add(returned.experiences, text(data, "slug"));
          // The role's skills come back with it (amended 2026-12-01): an answer about the role names them.
          for (const usage of listOf(data.skills))
            add(returned.skillSlugs, text(usage, "skillSlug"));
        }
        break;
      case "search_cv":
        for (const hit of listOf(data)) {
          add(returned.experiences, text(hit, "experienceSlug"));
          if (hit.kind === "skill") add(returned.skillNames, text(hit, "skill"));
          // A technology the CV lacks comes back with the CV skills that do its job: the answer names them as similar.
          if (hit.kind === "related" && Array.isArray(hit.similarSkills)) {
            for (const name of hit.similarSkills)
              if (typeof name === "string") add(returned.skillNames, name);
          }
        }
        break;
      case "list_skills":
        for (const item of listOf(data)) add(returned.skillSlugs, text(item, "slug"));
        break;
      case "list_case_studies":
        for (const item of listOf(data)) add(returned.caseStudies, text(item, "slug"));
        break;
      case "get_case_study": {
        const slug = isFields(data) ? text(data, "slug") : null;
        if (slug !== null && !returned.readCaseStudies.includes(slug)) {
          returned.readCaseStudies.push(slug);
        }
        break;
      }
      case "get_workflow":
        returned.workflow ||= listOf(data).length > 0;
        break;
      default:
        // get_profile gives no chip, and an unknown tool is not evidence.
        break;
    }
  }
  return returned;
}

/**
 * The company as answers write it: the part before any "(…)", then its first word when that word is distinctive
 * (four letters or more: "Ringier" for "Ringier AG"), otherwise its first two ("CN Group", "JWP Connatix").
 */
function shortName(company: string): string {
  const words = (company.split(" (")[0] ?? company).trim().split(/\s+/);
  const first = words[0] ?? company;
  return first.length >= 4 || words.length === 1 ? first : words.slice(0, 2).join(" ");
}

/**
 * Where the answer first names `name` as a whole word, or -1. A skill of one word keeps its case, so the verb "go" is
 * not Go; a name of several words cannot be an ordinary word, and answers write it in lower case ("spec-driven
 * development"), so its case is ignored. `anyCase` ignores it for any name: a company is not an ordinary word, and
 * answers do not keep its case ("Incorom" for INCOROM, on the preview pass of 2026-12-01).
 */
function firstMention(answer: string, name: string, anyCase = false): number {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const flags = anyCase || /\s/.test(name) ? "iu" : "u";
  return answer.search(new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, flags));
}

/**
 * The source chips of an answer (ADR 0016): records this turn's tools returned and the answer names, in the order
 * it first names them, then the records read in full that it does not name (a case study, the working method).
 * Each once, at most four. Ids: `experience:<slug>`, `skill:<slug>`, `case-study:<slug>`, `workflow`.
 */
export function answerSources(
  answer: string,
  outputs: readonly ToolOutput[],
  catalog: SourceCatalog,
): string[] {
  const returned = returnedBy(outputs);
  const named: { source: string; at: number }[] = [];
  const name = (source: string, label: string, anyCase = false) => {
    const at = firstMention(answer, label, anyCase);
    if (at !== -1) named.push({ source, at });
  };

  for (const experience of catalog.experiences) {
    if (returned.experiences.has(experience.slug)) {
      name(`experience:${experience.slug}`, shortName(experience.company), true);
    }
  }
  for (const skill of catalog.skills) {
    if (returned.skillSlugs.has(skill.slug) || returned.skillNames.has(skill.name)) {
      name(`skill:${skill.slug}`, skill.name);
    }
  }
  for (const study of catalog.caseStudies) {
    if (returned.caseStudies.has(study.slug) || returned.readCaseStudies.includes(study.slug)) {
      name(`case-study:${study.slug}`, study.title);
    }
  }

  const read = [
    ...returned.readCaseStudies.map((slug) => `case-study:${slug}`),
    ...(returned.workflow ? ["workflow"] : []),
  ];
  const ordered = [...named.sort((a, b) => a.at - b.at).map(({ source }) => source), ...read];
  return [...new Set(ordered)].slice(0, maxSources);
}

/**
 * Every record the tools returned that has a place on the page, with no answer to match: the MCP server's links after
 * a tool's result, where the answer is written by the client's model, out of reach. Roles, then skills, then case
 * studies, each in the catalog's order (newest role first, the most important skill first), then the working method;
 * each once. A record the catalog does not have is left out, as is the profile (the page has no section for it).
 */
export function returnedSources(outputs: readonly ToolOutput[], catalog: SourceCatalog): string[] {
  const returned = returnedBy(outputs);
  return [
    ...catalog.experiences
      .filter(({ slug }) => returned.experiences.has(slug))
      .map(({ slug }) => `experience:${slug}`),
    ...catalog.skills
      .filter(({ slug, name }) => returned.skillSlugs.has(slug) || returned.skillNames.has(name))
      .map(({ slug }) => `skill:${slug}`),
    ...catalog.caseStudies
      .filter(
        ({ slug }) => returned.caseStudies.has(slug) || returned.readCaseStudies.includes(slug),
      )
      .map(({ slug }) => `case-study:${slug}`),
    ...(returned.workflow ? ["workflow"] : []),
  ];
}
