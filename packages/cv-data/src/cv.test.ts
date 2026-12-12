import {
  cvDataSchema,
  relatedTechnologies,
  skillAliases,
  technologiesIn,
  toYearMonth,
  unmatchedTechnologies,
} from "@mirelnan/domain";
import { describe, expect, it } from "vitest";
import { cvData } from "./cv";

/** Every value stored under `key`, at any depth: `valuesOf(cvData, "skillSlug")`. */
function valuesOf(value: unknown, key: string): unknown[] {
  if (Array.isArray(value)) {
    return value.flatMap((item) => valuesOf(item, key));
  }
  if (value !== null && typeof value === "object") {
    return Object.entries(value as Record<string, unknown>).flatMap(([name, child]) =>
      name === key ? [child] : valuesOf(child, key),
    );
  }
  return [];
}

/** Every text in the data, at any depth, for the content rules. */
function textsOf(value: unknown): string[] {
  if (typeof value === "string") {
    return [value];
  }
  if (value !== null && typeof value === "object") {
    return Object.values(value as Record<string, unknown>).flatMap(textsOf);
  }
  return [];
}

function duplicates(values: string[]) {
  return values.filter((value, index) => values.indexOf(value) !== index);
}

const slugs = (list: { slug: string }[]) => list.map((item) => item.slug);

describe("cvData", () => {
  it("matches the domain schemas", () => {
    const result = cvDataSchema.safeParse(cvData);
    expect(result.error?.issues ?? []).toEqual([]);
  });

  it.each([
    ["sources", slugs(cvData.sources)],
    ["experiences", slugs(cvData.experiences)],
    ["skills", slugs(cvData.skills)],
    ["industries", slugs(cvData.industries)],
    ["products", slugs(cvData.products)],
    ["case studies", slugs(cvData.caseStudies)],
    ["education", slugs(cvData.education)],
    ["languages", cvData.languages.map((language) => language.code)],
    ["workflow steps", slugs(cvData.workflow)],
  ])("has unique %s", (_name, values) => {
    expect(duplicates(values)).toEqual([]);
  });

  it("lists each skill of an experience once per phase", () => {
    const repeated = cvData.experiences.flatMap((experience) =>
      duplicates(
        experience.skills.map(
          (usage) => `${experience.slug}/${usage.phaseSlug ?? "-"}/${usage.skillSlug}`,
        ),
      ),
    );
    expect(repeated).toEqual([]);
  });

  it("links every skill to at least one experience or project", () => {
    // The CV's "Technical skills" are the union of the roles' and the projects' skills, so each has a place to show.
    const used = new Set(
      [...cvData.experiences, ...cvData.projects].flatMap((record) =>
        record.skills.map((usage) => usage.skillSlug),
      ),
    );
    expect(slugs(cvData.skills).filter((slug) => !used.has(slug))).toEqual([]);
  });

  it("keeps competencies apart from skills", () => {
    // A broad term that is also a skill would be counted twice: once for search, once with years.
    const names = new Set(cvData.skills.map((skill) => skill.name.toLowerCase()));
    expect(cvData.profile.competencies.filter((term) => names.has(term.toLowerCase()))).toEqual([]);
  });

  it("lists experiences newest first", () => {
    const starts = cvData.experiences.map((experience) => experience.period.start);
    expect(starts).toEqual(starts.toSorted().reverse());
  });

  it("features four highlights, ranked 1 to 4: one card each in the Highlights grid", () => {
    const ranks = [...cvData.experiences, ...cvData.projects]
      .flatMap((record) => record.highlights)
      .flatMap((highlight) => (highlight.featured === null ? [] : [highlight.featured.rank]));
    expect(ranks.toSorted((a, b) => a - b)).toEqual([1, 2, 3, 4]);
  });
});

describe("references", () => {
  it.each([
    ["sourceSlug", slugs(cvData.sources)],
    ["skillSlug", slugs(cvData.skills)],
    ["skillSlugs", slugs(cvData.skills)],
    ["industrySlug", slugs(cvData.industries)],
    ["productSlug", slugs(cvData.products)],
  ])("every %s points to a registered record", (key, known) => {
    // `.flat()` opens the lists, e.g. a case study's `skillSlugs`.
    const unknown = valuesOf(cvData, key)
      .flat()
      .filter((value) => !known.includes(String(value)));
    expect(unknown).toEqual([]);
  });

  it("every case study is about a registered experience, phase or project", () => {
    const unknown = cvData.caseStudies.filter(({ about }) => {
      if (about.kind === "project") {
        return !cvData.projects.some((project) => project.slug === about.projectSlug);
      }
      const experience = cvData.experiences.find((item) => item.slug === about.experienceSlug);
      return (
        experience === undefined ||
        (about.phaseSlug !== null &&
          !experience.phases.some((phase) => phase.slug === about.phaseSlug))
      );
    });
    expect(unknown.map((caseStudy) => caseStudy.slug)).toEqual([]);
  });
});

// The related skills (domain/rules/related-skills.ts) name only what the CV does not: a technology added to the CV
// fails here until it leaves the lists, and a list pointing at a skill that is gone fails too (owner decision,
// 2026-12-12). The comparison is the one job match and the chat use: case and spelling do not matter.
describe("related skills", () => {
  const listed = [
    ...relatedTechnologies.flatMap(({ names }) => names.map((name) => ["related", name] as const)),
    ...skillAliases.flatMap(({ names }) => names.map((name) => ["alias", name] as const)),
    ...unmatchedTechnologies.map((name) => ["missing", name] as const),
  ];

  it("lists no technology that is a CV skill (the skill wins: remove it from the lists)", () => {
    const isSkill = listed.filter(([, name]) =>
      technologiesIn(name, cvData.skills).some(({ kind }) => kind === "skill"),
    );
    expect(isSkill).toEqual([]);
  });

  it("points every related technology and alias at a skill in the CV", () => {
    const known = new Set(slugs(cvData.skills));
    const targets = [
      ...relatedTechnologies.flatMap(({ relatedTo }) => relatedTo),
      ...skillAliases.map(({ skill }) => skill),
    ];
    expect([...new Set(targets)].filter((slug) => !known.has(slug))).toEqual([]);
  });

  // The chat's search leaves a listed technology's words out of the query, since the CV does not name it (2026-12-12:
  // "Java" found JavaScript, "Chai" a "chain" and "Gemini Code Assist" Claude Code). A text that names one breaks that.
  // A skill link's context note is left out: the page shows it, but neither the search nor job match reads it, and the
  // portfolio's notes name GitHub Actions, which stays a related technology (owner decision, 2026-12-12).
  it("names no related or missing technology in the CV's text the AI reads", () => {
    const withoutNotes = JSON.parse(
      JSON.stringify(cvData, (key, value: unknown) => (key === "contextNote" ? undefined : value)),
    ) as unknown;
    // One call over every text (0.6 ms a call, and a call per text timed out under turbo): " | " stays in the
    // normalised text, so no name is read across two texts.
    const named = technologiesIn(textsOf(withoutNotes).join(" | "), cvData.skills)
      .filter(({ kind }) => kind === "related" || kind === "missing")
      .map(({ name }) => name);
    expect(named).toEqual([]);
  });
});

describe("content rules", () => {
  const texts = textsOf(cvData);

  it("contains no phone number", () => {
    // A run of digits and separators with 9 or more digits; dates like 2026-11-03 have only 8.
    const phoneLike = texts.flatMap((text) => text.match(/\+?\d[\d\s().-]{7,}\d/g) ?? []);
    expect(phoneLike.filter((match) => match.replace(/\D/g, "").length >= 9)).toEqual([]);
  });

  it("contains no change counts", () => {
    expect(texts.filter((text) => /\b\d+\s+changes\b/i.test(text))).toEqual([]);
  });

  // The other excluded topics are checked by the `private terms` pre-commit job: their patterns would reveal
  // what they exclude, so they stay out of the repository.

  it("lists only projects released by the current month", () => {
    // Months compare as strings because they are all YYYY-MM.
    const currentMonth = toYearMonth(new Date());
    const future = cvData.projects.filter(
      (project) =>
        project.releasedOn > currentMonth ||
        (project.offlineSince !== null && project.offlineSince > currentMonth),
    );
    expect(future).toEqual([]);
  });
});
