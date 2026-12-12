import {
  skillTenure,
  slugSchema,
  type Experience,
  type Repositories,
  type YearMonth,
} from "@mirelnan/domain";
import { z } from "zod";
import { tenurePhrase } from "../shared/tenure-phrase";

/** The ports the chat tools may read. `products` is absent on purpose: product text is site context only. */
export type CvRepositories = Pick<
  Repositories,
  | "profile"
  | "experiences"
  | "projects"
  | "skills"
  | "caseStudies"
  | "workflow"
  | "languages"
  | "education"
>;

export type ToolResult =
  | { ok: true; data: unknown }
  | { ok: false; error: "unknown_tool" | "invalid_input" | "not_found" };

interface Context {
  repos: CvRepositories;
  now: YearMonth;
}

const maxSearchResults = 10;

/** Validates the raw input first, then runs the handler. A handler that returns `null` means "not found". */
function tool<S extends z.ZodType>(
  schema: S,
  handler: (input: z.output<S>, context: Context) => Promise<unknown>,
): (raw: unknown, context: Context) => Promise<ToolResult> {
  return async (raw, context) => {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "invalid_input" };
    }
    const data = await handler(parsed.data, context);
    return data === null ? { ok: false, error: "not_found" } : { ok: true, data };
  };
}

const noInput = z.strictObject({});
const slugInput = z.strictObject({ slug: slugSchema });
const searchInput = z.strictObject({ query: z.string().trim().min(1).max(200) });

/** A search result. Every hit names the source of its claim, so an answer can cite it. */
type SearchHit =
  | {
      kind: "highlight";
      experienceSlug: string;
      ownership: "owned" | "contributed";
      text: string;
      sourceSlug: string;
    }
  | {
      kind: "highlight";
      projectSlug: string;
      // A personal project is the owner's alone, so each of its highlights is owned.
      ownership: "owned";
      text: string;
      sourceSlug: string;
    }
  | { kind: "skill"; experienceSlug: string; skill: string; category: string; sourceSlug: string }
  | { kind: "skill"; projectSlug: string; skill: string; category: string; sourceSlug: string };

/** Lower case, with hyphens and runs of spaces read as one space: "Spec-Driven" and "spec  driven" are alike. */
const normalized = (text: string) =>
  text
    .toLowerCase()
    .replace(/[-\s]+/g, " ")
    .trim();

/**
 * Words a visitor adds around the term they mean ("AI tools", "experience with Claude"). They say nothing about which
 * part of the CV is meant, and a text rarely repeats them, so they are dropped from a query; a query made only of
 * them is searched as it is.
 */
const genericWords = new Set(
  (
    "a an the and or of in on for to with at by his your you my mirel " +
    "experience tool tools skill skills technology technologies stack"
  ).split(" "),
);

/**
 * Short names a visitor types for a technology the CV writes in full. Each still matches as typed too; the map holds
 * only abbreviations, never a neighbouring technology (2026-12-07: "TS" and "SCSS" found nothing, and the prompt
 * forbids searching again with other words).
 */
const queryAliases: ReadonlyMap<string, string> = new Map([
  ["ts", "typescript"],
  ["js", "javascript"],
  ["scss", "sass"],
]);

/** A version written as its own word ("17", "17+", "v2.2"): the version is never checked (owner decision, 2026-12-06). */
const versionWord = /^v?\d+(\.\d+)*\+?$/;

/**
 * The pattern for one word of a query, matched at the start of a word. "reactjs" also finds "React.js" (and the
 * reverse), and "angularjs" stays AngularJS, never Angular. A version glued to a name of three letters or more
 * ("html5", "vue3") is dropped, so "html5" finds HTML. Exported for its tests.
 */
export function wordPattern(word: string): RegExp {
  const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!/^\w/.test(word)) return new RegExp(escape(word));
  const js = /^([a-z]{2,})\.?js$/.exec(word);
  if (js) return new RegExp(`\\b${js[1] ?? ""}\\.?js`);
  const versioned = /^([a-z]{3,})\d+$/.exec(word);
  const stem = versioned?.[1] ?? word;
  const alias = queryAliases.get(stem);
  return new RegExp(
    alias === undefined ? `\\b${escape(stem)}` : `\\b(?:${escape(stem)}|${alias})\\b`,
  );
}

/**
 * Scores a text against a query, word by word. Each word matches at the start of a word (`wordPattern`), so "ai" finds
 * "AI" and "AI-driven" but not "campaign", and "transform" still finds "transformation". Words are escaped: they are
 * searched as text, never run as patterns; a word that starts with a symbol (".NET") is matched anywhere. A version on
 * its own is dropped. A text must contain
 * every word of a short query; from three words on, one may be missing, because a visitor often adds a word the CV
 * does not use ("spec driven development"). Generic words are dropped first. Returns how many words matched, or null
 * when the text does not match.
 */
function queryScorer(query: string): (text: string) => number | null {
  const words = normalized(query).split(" ");
  const specific = words.filter((word) => !genericWords.has(word));
  const kept = specific.length > 0 ? specific : words;
  // "Angular 17" searches Angular: a version on its own is dropped, unless the query is only a version.
  const named = kept.filter((word) => !versionWord.test(word));
  const patterns = (named.length > 0 ? named : kept).map(wordPattern);
  const required = patterns.length >= 3 ? patterns.length - 1 : patterns.length;
  return (text) => {
    const haystack = normalized(text);
    const score = patterns.filter((pattern) => pattern.test(haystack)).length;
    return score >= required ? score : null;
  };
}

/** "ended" when the period has an end month, "ongoing" otherwise: the model cannot tell from dates alone. */
const statusOf = (experience: Experience) =>
  experience.period.end === null ? ("ongoing" as const) : ("ended" as const);

const summaryOf = (experience: Experience) => ({
  slug: experience.slug,
  company: experience.company,
  role: experience.role,
  period: experience.period,
  status: statusOf(experience),
});

const tools = {
  get_profile: tool(noInput, async (_input, { repos }) => {
    // Competencies are kept for search engines only (CLAUDE.md): they are never shown or quoted.
    const [{ competencies: _competencies, ...profile }, languages, education] = await Promise.all([
      repos.profile.get(),
      repos.languages.list(),
      repos.education.list(),
    ]);
    // Languages and education are on the page; without them the chat said the CV mentions no language (2026-12-11).
    // A language keeps the CV's words and its level, nothing more: any field here is read as the CV's ("the CV marks it
    // as fluent", "which the CV describes as fluent", 2026-12-12). What a level means is the prompt's rule.
    return {
      ...profile,
      languages: languages.map(({ name, proficiency, cefrLevel }) => ({
        name,
        proficiency,
        cefrLevel,
      })),
      education: education.map(({ degree, institution, startYear, endYear }) => ({
        degree,
        institution,
        startYear,
        endYear,
      })),
    };
  }),

  list_experiences: tool(noInput, async (_input, { repos }) =>
    (await repos.experiences.list()).map(summaryOf),
  ),

  get_experience: tool(slugInput, async ({ slug }, { repos }) => {
    const experience = await repos.experiences.getBySlug(slug);
    if (experience === null) {
      return null;
    }
    // Products never reach the model: they are site context only.
    const { products: _products, ...withoutProducts } = experience;
    return { ...withoutProducts, status: statusOf(experience) };
  }),

  search_cv: tool(searchInput, async ({ query }, { repos }) => {
    const scoreOf = queryScorer(query);
    const [experiences, projects, skills] = await Promise.all([
      repos.experiences.list(),
      repos.projects.list(),
      repos.skills.list(),
    ]);
    const skillsBySlug = new Map(skills.map((skill) => [skill.slug, skill] as const));

    /** A skill matches by its name and its category, read with spaces ("testing and tooling"). */
    const matchingSkill = (skillSlug: string) => {
      const skill = skillsBySlug.get(skillSlug);
      if (skill === undefined) return null;
      const category = normalized(skill.category);
      const score = scoreOf(`${skill.name} ${category}`);
      return score === null ? null : { score, skill: skill.name, category };
    };

    const found: { hit: SearchHit; score: number }[] = [];
    for (const experience of experiences) {
      for (const highlight of experience.highlights) {
        const score = scoreOf(highlight.body);
        if (score !== null) {
          found.push({
            score,
            hit: {
              kind: "highlight",
              experienceSlug: experience.slug,
              ownership: highlight.ownership,
              text: highlight.body,
              sourceSlug: highlight.sourceSlug,
            },
          });
        }
      }
      for (const link of experience.skills) {
        const match = matchingSkill(link.skillSlug);
        if (match) {
          const { score, ...skill } = match;
          found.push({
            score,
            hit: {
              kind: "skill",
              experienceSlug: experience.slug,
              ...skill,
              sourceSlug: link.sourceSlug,
            },
          });
        }
      }
    }
    // Personal projects come after the roles: among hits that match equally well, client work is shown first.
    for (const project of projects) {
      for (const highlight of project.highlights) {
        const score = scoreOf(highlight.body);
        if (score !== null) {
          found.push({
            score,
            hit: {
              kind: "highlight",
              projectSlug: project.slug,
              ownership: "owned",
              text: highlight.body,
              sourceSlug: highlight.sourceSlug,
            },
          });
        }
      }
      for (const link of project.skills) {
        const match = matchingSkill(link.skillSlug);
        if (match) {
          const { score, ...skill } = match;
          found.push({
            score,
            hit: {
              kind: "skill",
              projectSlug: project.slug,
              ...skill,
              sourceSlug: link.sourceSlug,
            },
          });
        }
      }
    }
    // The best matches first; the sort is stable, so equal scores keep the order above.
    return found
      .sort((a, b) => b.score - a.score)
      .slice(0, maxSearchResults)
      .map(({ hit }) => hit);
  }),

  list_skills: tool(noInput, async (_input, { repos, now }) => {
    const [experiences, projects, skills] = await Promise.all([
      repos.experiences.list(),
      repos.projects.list(),
      repos.skills.list(),
    ]);
    const tenure = skillTenure(experiences, projects, now);
    return skills.flatMap((skill) => {
      const used = tenure.get(skill.slug);
      return used === undefined
        ? []
        : [
            {
              slug: skill.slug,
              name: skill.name,
              category: skill.category,
              tenure: tenurePhrase(used.months),
            },
          ];
    });
  }),

  list_case_studies: tool(noInput, async (_input, { repos }) =>
    (await repos.caseStudies.list()).map(({ slug, title, context }) => ({ slug, title, context })),
  ),

  get_case_study: tool(slugInput, async ({ slug }, { repos }) => repos.caseStudies.getBySlug(slug)),

  get_workflow: tool(noInput, async (_input, { repos }) => repos.workflow.list()),
};

export const cvToolNames = Object.keys(tools) as (keyof typeof tools)[];

/** The input schema of each tool: the same objects that validate the input, reused to describe the tool to the model. */
export const cvToolInputSchemas = {
  get_profile: noInput,
  list_experiences: noInput,
  get_experience: slugInput,
  search_cv: searchInput,
  list_skills: noInput,
  list_case_studies: noInput,
  get_case_study: slugInput,
  get_workflow: noInput,
} as const;

export async function runCvTool(
  name: string,
  rawInput: unknown,
  repos: CvRepositories,
  now: YearMonth,
): Promise<ToolResult> {
  if (!Object.hasOwn(tools, name)) {
    return { ok: false, error: "unknown_tool" };
  }
  return tools[name as keyof typeof tools](rawInput, { repos, now });
}
