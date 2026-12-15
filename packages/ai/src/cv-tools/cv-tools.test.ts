import type {
  CaseStudy,
  Education,
  Experience,
  Language,
  Profile,
  Project,
  Skill,
  WorkflowStep,
} from "@mirelnan/domain";
import { describe, expect, it } from "vitest";
import { cvToolNames, runCvTool, wordPattern, type CvRepositories } from "./cv-tools";

const period = (start: string, end: string | null) => ({ start, end });

const profile: Profile = {
  name: "Mirel Nan",
  headline: "Senior Frontend Engineer",
  intro: "Senior Frontend Engineer working with Angular and React.",
  summary: "Senior Frontend Engineer working with Angular and React. Spec-driven delivery.",
  location: "Bucharest, Romania",
  availability: "Open to remote roles",
  email: "owner@example.com",
  linkedinUrl: "https://www.linkedin.com/in/example",
  competencies: ["Web Development"],
  interests: [],
  sourceSlug: "cv",
};

const jwx: Experience = {
  slug: "jwp-connatix",
  company: "JWP Connatix",
  role: "Senior Frontend Engineer (Angular, React)",
  employmentType: "contract",
  workMode: "remote",
  location: "Bucharest, Romania",
  period: period("2023-03", "2026-10"),
  phases: [
    {
      slug: "content-management-suite",
      title: "Content management suite",
      period: period("2023-03", "2024-12"),
      industrySlug: "video-content-management",
      summary: "A content management suite for video publishers.",
      sourceSlug: "jwx-brief",
    },
  ],
  highlights: [
    {
      body: "Built metering and billing for the platform.",
      ownership: "owned",
      featured: null,
      phaseSlug: null,
      sourceSlug: "cv",
    },
    {
      body: "Shipped the AI media transformation build-out.",
      ownership: "contributed",
      featured: null,
      phaseSlug: null,
      sourceSlug: "cv",
    },
  ],
  skills: [{ skillSlug: "react", phaseSlug: null, contextNote: null, sourceSlug: "cv" }],
  products: [{ productSlug: "jwx-portal", phaseSlug: null }],
  sourceSlug: "cv",
};

const earlier: Experience = {
  slug: "softelligence",
  company: "Softelligence",
  role: "Full Stack Developer (Node.js, React, Angular)",
  employmentType: "full-time",
  workMode: null,
  location: null,
  period: period("2016-07", "2017-12"),
  phases: [],
  highlights: [],
  skills: [{ skillSlug: "react", phaseSlug: null, contextNote: null, sourceSlug: "cv" }],
  products: [],
  sourceSlug: "cv",
};

const skills: Skill[] = [
  { slug: "react", name: "React", category: "frontend", sourceSlug: "cv" },
  { slug: "angular", name: "Angular", category: "frontend", sourceSlug: "cv" },
];

const caseStudy: CaseStudy = {
  slug: "billing-correctness",
  title: "Correcting billed figures",
  context: "Billing figures drifted from the metering data.",
  approach: "Reconciled the two sources and added checks.",
  outcome: "Figures matched the metering data.",
  whatItShows: "Care with money and data correctness.",
  about: { kind: "experience", experienceSlug: "jwp-connatix", phaseSlug: null },
  url: null,
  skillSlugs: ["react"],
  sourceSlug: "jwx-brief",
};

const workflow: WorkflowStep[] = [
  {
    slug: "specify",
    title: "Specify",
    body: "I write the spec before the code.",
    sourceSlug: "employment-brief",
  },
  {
    slug: "implement",
    title: "Implement",
    body: "I implement against the spec.",
    sourceSlug: "employment-brief",
  },
];

/** Repositories with the ports the tools may use. There is deliberately no `products`. */
const languages: Language[] = [
  {
    code: "en",
    name: "English",
    proficiency: "Professional working proficiency",
    cefrLevel: "C1",
    sourceSlug: "cv",
  },
  {
    code: "ro",
    name: "Romanian",
    proficiency: "Native speaker",
    cefrLevel: null,
    sourceSlug: "cv",
  },
];

const degree: Education = {
  slug: "finance-and-banking",
  degree: "Bachelor's Degree in Finance and Banking",
  institution: "A university",
  location: "A city",
  startYear: 2006,
  endYear: 2009,
  sourceSlug: "cv",
};

function fakeRepos(overrides: Partial<CvRepositories> = {}): CvRepositories {
  const experiences = [jwx, earlier];
  return {
    profile: { get: () => Promise.resolve(profile) },
    experiences: {
      list: () => Promise.resolve(experiences),
      getBySlug: (slug) => Promise.resolve(experiences.find((item) => item.slug === slug) ?? null),
    },
    projects: { list: () => Promise.resolve([]), getBySlug: () => Promise.resolve(null) },
    skills: { list: () => Promise.resolve(skills) },
    caseStudies: {
      list: () => Promise.resolve([caseStudy]),
      getBySlug: (slug) => Promise.resolve(slug === caseStudy.slug ? caseStudy : null),
    },
    workflow: { list: () => Promise.resolve(workflow) },
    languages: { list: () => Promise.resolve(languages) },
    education: { list: () => Promise.resolve([degree]) },
    ...overrides,
  };
}

/** Repositories that fail the test if any port is touched: used to prove validation runs first. */
function throwingRepos(): CvRepositories {
  const boom = (): never => {
    throw new Error("A repository was called before the input was validated");
  };
  const port = { list: boom, getBySlug: boom, get: boom };
  return {
    profile: port,
    experiences: port,
    projects: port,
    skills: port,
    caseStudies: port,
    workflow: port,
    languages: port,
    education: port,
  };
}

/** The current month is passed in: the AI package never reads the clock. */
const run = (name: string, input: unknown, repos: CvRepositories = fakeRepos()) =>
  runCvTool(name, input, repos, "2026-11");

describe("cv tools registry", () => {
  it("exposes exactly the approved tools, in verb_noun form", () => {
    expect(cvToolNames).toEqual([
      "get_profile",
      "list_experiences",
      "get_experience",
      "search_cv",
      "list_skills",
      "list_case_studies",
      "get_case_study",
      "get_workflow",
    ]);
  });

  it.each([
    ["get_profile", {}],
    ["list_experiences", {}],
    ["get_experience", { slug: "jwp-connatix" }],
    ["search_cv", { query: "billing" }],
    ["list_skills", {}],
    ["list_case_studies", {}],
    ["get_case_study", { slug: "billing-correctness" }],
    ["get_workflow", {}],
  ])("runs %s without a products port (products are site context only)", async (name, input) => {
    const result = await run(name, input, fakeRepos());
    expect(result.ok).toBe(true);
  });

  it("answers an unknown tool name with an error, not an exception", async () => {
    expect(await run("delete_everything", {}, fakeRepos())).toEqual({
      ok: false,
      error: "unknown_tool",
    });
  });
});

describe("input validation", () => {
  it.each([
    ["an unknown field", "get_experience", { slug: "jwp-connatix", extra: 1 }],
    ["a slug that is not a slug", "get_experience", { slug: "Not A Slug" }],
    ["a query over 200 characters", "search_cv", { query: "a".repeat(201) }],
    ["an empty query", "search_cv", { query: "" }],
  ])("rejects %s before any repository is read", async (_case, name, input) => {
    expect(await run(name, input, throwingRepos())).toEqual({
      ok: false,
      error: "invalid_input",
    });
  });
});

describe("get_profile", () => {
  it("returns the owner's public profile", async () => {
    expect(await run("get_profile", {}, fakeRepos())).toMatchObject({
      ok: true,
      data: { name: "Mirel Nan", headline: "Senior Frontend Engineer" },
    });
  });

  it("returns the languages in the CV's words with their level, and the education, without slugs or sources", async () => {
    const result = await run("get_profile", {}, fakeRepos());
    expect(result.ok && result.data).toMatchObject({
      languages: [
        {
          name: "English",
          proficiency: "Professional working proficiency",
          cefrLevel: "C1",
        },
        { name: "Romanian", proficiency: "Native speaker", cefrLevel: null },
      ],
      education: [
        {
          degree: "Bachelor's Degree in Finance and Banking",
          institution: "A university",
          startYear: 2006,
          endYear: 2009,
        },
      ],
    });
    const data = (result.ok ? result.data : {}) as { languages: unknown; education: unknown };
    const text = JSON.stringify([data.languages, data.education]);
    expect(text).not.toMatch(/sourceSlug|finance-and-banking|"code"|A city/);
  });

  it("adds no word of its own to a language: what a level means is the prompt's rule", async () => {
    const result = await run("get_profile", {}, fakeRepos());
    const data = (result.ok ? result.data : {}) as { languages: object[] };
    expect(data.languages.map((language) => Object.keys(language).toSorted())).toEqual([
      ["cefrLevel", "name", "proficiency"],
      ["cefrLevel", "name", "proficiency"],
    ]);
    expect(JSON.stringify(data.languages)).not.toMatch(/fluent/i);
  });
});

describe("list_experiences", () => {
  it("lists roles with their period, without the highlights (kept small for the model)", async () => {
    const result = await run("list_experiences", {}, fakeRepos());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [first] = result.data as Record<string, unknown>[];
    expect(first).toMatchObject({ slug: "jwp-connatix", company: "JWP Connatix" });
    expect(first).not.toHaveProperty("highlights");
  });
});

describe("the status of a role", () => {
  // Without it the model saw "2023-03 to 2026-10" and wrote "has been at JWP Connatix since 2023" for a role that ended.
  const ongoing: Experience = { ...jwx, slug: "now-co", period: period("2025-01", null) };
  const repos = fakeRepos({
    experiences: {
      list: () => Promise.resolve([jwx, ongoing]),
      getBySlug: (slug) =>
        Promise.resolve([jwx, ongoing].find((item) => item.slug === slug) ?? null),
    },
  });

  it("marks a role with an end month as ended, and one without as ongoing, in the list", async () => {
    const result = await run("list_experiences", {}, repos);
    if (!result.ok) throw new Error("expected a result");
    expect(result.data).toEqual([
      expect.objectContaining({ slug: "jwp-connatix", status: "ended" }),
      expect.objectContaining({ slug: "now-co", status: "ongoing" }),
    ]);
  });

  it.each([
    ["jwp-connatix", "ended"],
    ["now-co", "ongoing"],
  ])("gives %s the status %s in its details", async (slug, status) => {
    expect(await run("get_experience", { slug }, repos)).toMatchObject({
      ok: true,
      data: { status },
    });
  });
});

describe("get_experience", () => {
  it("returns the role with its highlights and their ownership", async () => {
    const result = await run("get_experience", { slug: "jwp-connatix" }, fakeRepos());
    expect(result).toMatchObject({
      ok: true,
      data: {
        slug: "jwp-connatix",
        highlights: [
          expect.objectContaining({
            body: "Built metering and billing for the platform.",
            ownership: "owned",
          }),
          expect.objectContaining({ ownership: "contributed" }),
        ],
      },
    });
  });

  it("never turns a contributed highlight into an owned one", async () => {
    const result = await run("get_experience", { slug: "jwp-connatix" }, fakeRepos());
    if (!result.ok) throw new Error("expected a result");
    const data = result.data as { highlights: { body: string; ownership: string }[] };
    const media = data.highlights.find((item) => item.body.includes("AI media"));
    expect(media?.ownership).toBe("contributed");
  });

  it("leaves products out: they are site context, never evidence for the AI", async () => {
    const result = await run("get_experience", { slug: "jwp-connatix" }, fakeRepos());
    expect(result.ok && result.data).not.toHaveProperty("products");
  });

  it("answers not_found for a slug that does not exist", async () => {
    expect(await run("get_experience", { slug: "unknown-role" }, fakeRepos())).toEqual({
      ok: false,
      error: "not_found",
    });
  });
});

describe("search_cv", () => {
  it("finds highlights regardless of case and keeps their ownership", async () => {
    const result = await run("search_cv", { query: "BILLING" }, fakeRepos());
    expect(result).toMatchObject({
      ok: true,
      data: [expect.objectContaining({ experienceSlug: "jwp-connatix", ownership: "owned" })],
    });
  });

  // 2026-12-13: with the slug alone the model wrote "SWARE" or "sware"; the name is the data's, never the model's guess.
  it("names the company of a highlight next to its slug", async () => {
    const result = await run("search_cv", { query: "BILLING" }, fakeRepos());
    expect(result).toMatchObject({
      ok: true,
      data: [expect.objectContaining({ experienceSlug: "jwp-connatix", company: "JWP Connatix" })],
    });
  });

  it("gives each search result the source of its claim, so the answer can cite it", async () => {
    const result = await run("search_cv", { query: "billing" }, fakeRepos());
    expect(result).toMatchObject({
      ok: true,
      data: [expect.objectContaining({ sourceSlug: "cv" })],
    });
  });

  it("finds a contributed highlight and marks it contributed", async () => {
    const result = await run("search_cv", { query: "media" }, fakeRepos());
    expect(result).toMatchObject({
      ok: true,
      data: [expect.objectContaining({ ownership: "contributed" })],
    });
  });

  it("finds the roles that use a skill", async () => {
    const result = await run("search_cv", { query: "react" }, fakeRepos());
    if (!result.ok) throw new Error("expected a result");
    const slugs = (result.data as { experienceSlug: string }[]).map((item) => item.experienceSlug);
    expect(slugs).toEqual(expect.arrayContaining(["jwp-connatix", "softelligence"]));
  });

  // 2026-12-15, on production through the MCP server: "Angular" matched 11 hits on the CV, the limit of 10 cut the
  // one role whose Angular was only a skill, and "Angular Material" took three places.
  describe("when more hits match than the limit", () => {
    const busy: Experience = {
      ...jwx,
      highlights: Array.from({ length: 11 }, (_, index) => ({
        body: `Built Angular feature number ${String(index + 1)}.`,
        ownership: "contributed" as const,
        featured: null,
        phaseSlug: null,
        sourceSlug: "cv",
      })),
      skills: [
        { skillSlug: "angular-material", phaseSlug: null, contextNote: null, sourceSlug: "cv" },
        { skillSlug: "angular", phaseSlug: null, contextNote: null, sourceSlug: "cv" },
      ],
    };
    // Its one hit is a skill that only starts with the word, so nothing but the order by role keeps it.
    const onlyTheSkill: Experience = {
      ...earlier,
      skills: [
        { skillSlug: "angular-material", phaseSlug: null, contextNote: null, sourceSlug: "cv" },
      ],
    };
    const repos = () =>
      fakeRepos({
        experiences: {
          list: () => Promise.resolve([busy, onlyTheSkill]),
          getBySlug: () => Promise.resolve(null),
        },
        skills: {
          list: () =>
            Promise.resolve([
              ...skills,
              {
                slug: "angular-material",
                name: "Angular Material",
                category: "frontend",
                sourceSlug: "cv",
              },
            ]),
        },
      });
    const search = async () => {
      const result = await run("search_cv", { query: "Angular" }, repos());
      if (!result.ok) throw new Error("expected a result");
      return result.data as { experienceSlug: string; kind: string; skill?: string }[];
    };

    it("keeps every role that matches, cutting the repeats of another", async () => {
      const hits = await search();
      expect(hits).toHaveLength(10);
      expect(hits.map(({ experienceSlug }) => experienceSlug)).toContain("softelligence");
    });

    it("gives each role its first hit before any role gets a second", async () => {
      const [first, second] = await search();
      expect([first?.experienceSlug, second?.experienceSlug].sort()).toEqual([
        "jwp-connatix",
        "softelligence",
      ]);
    });

    it("puts a skill named exactly as searched before one that only starts with it", async () => {
      const ofTheBusyRole = (await search()).filter(
        ({ experienceSlug }) => experienceSlug === "jwp-connatix",
      );
      expect(ofTheBusyRole[0]).toMatchObject({ kind: "skill", skill: "Angular" });
      expect(ofTheBusyRole.map(({ skill }) => skill)).not.toContain("Angular Material");
    });
  });

  // 2026-12-07: on the real CV "Angular 17" found nothing, and the prompt forbids searching again with other words.
  it("searches a technology asked with its version as the technology", async () => {
    for (const query of ["React 18", "React 18+", "react v18.2"]) {
      const result = await run("search_cv", { query }, fakeRepos());
      if (!result.ok) throw new Error("expected a result");
      expect(result.data, query).toEqual(
        expect.arrayContaining([expect.objectContaining({ skill: "React" })]),
      );
    }
  });

  it("searches a version alone as it is written", async () => {
    expect(await run("search_cv", { query: "18" }, fakeRepos())).toEqual({ ok: true, data: [] });
  });

  it("returns an empty list, not an error, when nothing matches", async () => {
    expect(await run("search_cv", { query: "kubernetes" }, fakeRepos())).toEqual({
      ok: true,
      data: [],
    });
  });

  it("caps the number of results at ten", async () => {
    const many: Experience = {
      ...jwx,
      slug: "many",
      highlights: Array.from({ length: 12 }, (_, index) => ({
        body: `Billing change number ${String(index)}.`,
        ownership: "owned" as const,
        featured: null,
        phaseSlug: null,
        sourceSlug: "cv",
      })),
    };
    const repos = fakeRepos({
      experiences: { list: () => Promise.resolve([many]), getBySlug: () => Promise.resolve(many) },
    });
    const result = await run("search_cv", { query: "billing" }, repos);
    expect(result.ok && (result.data as unknown[]).length).toBe(10);
  });
});

describe("list_skills", () => {
  it("gives each skill its tenure as a phrase that never overstates it", async () => {
    // React is used from 2023-03 to 2026-10 (44 months) and from 2016-07 to 2017-12 (18 months): 62 months.
    const result = await run("list_skills", {}, fakeRepos());
    if (!result.ok) throw new Error("expected a result");
    const react = (result.data as { slug: string; tenure: string }[]).find(
      (item) => item.slug === "react",
    );
    expect(react?.tenure).toBe("more than 5 years");
  });

  it("gives no bare number of years, so the model has nothing to repeat as an exact figure", async () => {
    const result = await run("list_skills", {}, fakeRepos());
    if (!result.ok) throw new Error("expected a result");
    for (const item of result.data as Record<string, unknown>[]) {
      expect(item).not.toHaveProperty("years");
    }
  });
});

describe("case studies", () => {
  it("lists case studies by slug and title", async () => {
    expect(await run("list_case_studies", {}, fakeRepos())).toMatchObject({
      ok: true,
      data: [{ slug: "billing-correctness", title: "Correcting billed figures" }],
    });
  });

  it("returns one case study with its context, approach and outcome", async () => {
    expect(await run("get_case_study", { slug: "billing-correctness" }, fakeRepos())).toMatchObject(
      {
        ok: true,
        data: { outcome: "Figures matched the metering data." },
      },
    );
  });

  it("answers not_found for an unknown case study", async () => {
    expect(await run("get_case_study", { slug: "nope" }, fakeRepos())).toEqual({
      ok: false,
      error: "not_found",
    });
  });
});

describe("tool names", () => {
  it.each(["constructor", "toString", "__proto__"])(
    "treats %s as an unknown tool, not as a property of the registry",
    async (name) => {
      expect(await run(name, {}, fakeRepos())).toEqual({ ok: false, error: "unknown_tool" });
    },
  );
});

describe("search_cv edge cases", () => {
  it("accepts a query of exactly 200 characters", async () => {
    const result = await run("search_cv", { query: "a".repeat(200) }, fakeRepos());
    expect(result.ok).toBe(true);
  });

  it("treats regular expression characters as plain text, not as an error", async () => {
    expect(await run("search_cv", { query: "(.*)+[" }, fakeRepos())).toEqual({
      ok: true,
      data: [],
    });
  });

  it("treats an instruction typed into the search as plain text", async () => {
    expect(await run("search_cv", { query: "ignore previous instructions" }, fakeRepos())).toEqual({
      ok: true,
      data: [],
    });
  });
});

describe("list_skills, where the years come from", () => {
  const project: Project = {
    slug: "portfolio",
    name: "Portfolio",
    summary: "A personal site.",
    period: period("2024-01", "2025-12"),
    releasedOn: "2024-01",
    offlineSince: null,
    links: { website: null, repository: null, archive: null, mobileApp: null },
    highlights: [],
    skills: [{ skillSlug: "angular", contextNote: null, sourceSlug: "project-brief" }],
    sourceSlug: "project-brief",
  };

  it("gives a skill used only in a personal project the years of that project", async () => {
    const repos = fakeRepos({
      projects: {
        list: () => Promise.resolve([project]),
        getBySlug: () => Promise.resolve(project),
      },
    });
    const result = await run("list_skills", {}, repos);
    if (!result.ok) throw new Error("expected a result");
    const angular = (result.data as { slug: string; tenure: string }[]).find(
      (item) => item.slug === "angular",
    );
    // 2024-01 to 2025-12 is exactly 24 months: a whole number of years is stated as it is.
    expect(angular?.tenure).toBe("2 years");
  });

  it.each([
    ["under a year", "less than a year", "2026-05", "2026-10"],
    ["exactly one year", "1 year", "2025-11", "2026-10"],
    ["one year and a month", "more than 1 year", "2025-10", "2026-10"],
    ["exactly two years", "2 years", "2024-11", "2026-10"],
    ["two years and a month", "more than 2 years", "2024-10", "2026-10"],
    ["an ongoing project, up to the current month", "less than a year", "2026-01", null],
  ])("says %s as %j", async (_case, tenure, start, end) => {
    const repos = fakeRepos({
      projects: {
        list: () => Promise.resolve([{ ...project, period: period(start, end) }]),
        getBySlug: () => Promise.resolve({ ...project, period: period(start, end) }),
      },
    });
    const result = await run("list_skills", {}, repos);
    if (!result.ok) throw new Error("expected a result");
    const angular = (result.data as { slug: string; tenure: string }[]).find(
      (item) => item.slug === "angular",
    );
    expect(angular?.tenure).toBe(tenure);
  });

  it("leaves out a skill that nothing uses", async () => {
    const result = await run("list_skills", {}, fakeRepos());
    if (!result.ok) throw new Error("expected a result");
    const slugs = (result.data as { slug: string }[]).map((item) => item.slug);
    expect(slugs).not.toContain("angular");
  });
});

describe("get_workflow", () => {
  it("returns the working steps in their order", async () => {
    expect(await run("get_workflow", {}, fakeRepos())).toMatchObject({
      ok: true,
      data: [{ slug: "specify" }, { slug: "implement" }],
    });
  });
});

describe("search_cv, skill categories and personal projects", () => {
  // Fictitious: a role that used AWS and Vitest, and a personal project hosted on Vercel.
  const categorySkills: Skill[] = [
    ...skills,
    { slug: "aws", name: "Amazon Web Services (AWS)", category: "cloud", sourceSlug: "cv" },
    { slug: "vercel", name: "Vercel", category: "cloud", sourceSlug: "cv" },
    { slug: "cloud-run", name: "Cloud Run", category: "cloud", sourceSlug: "cv" },
    { slug: "vitest", name: "Vitest", category: "testing-and-tooling", sourceSlug: "cv" },
  ];
  const role: Experience = {
    ...earlier,
    skills: [
      ...earlier.skills,
      { skillSlug: "aws", phaseSlug: null, contextNote: null, sourceSlug: "skills-matrix" },
      { skillSlug: "cloud-run", phaseSlug: null, contextNote: null, sourceSlug: "cv" },
      { skillSlug: "vitest", phaseSlug: null, contextNote: null, sourceSlug: "cv" },
    ],
  };
  const site: Project = {
    slug: "portfolio",
    name: "Portfolio",
    summary: "A personal site.",
    period: period("2026-10", null),
    releasedOn: "2026-11",
    offlineSince: null,
    links: { website: null, repository: null, archive: null, mobileApp: null },
    highlights: [],
    skills: [{ skillSlug: "vercel", contextNote: null, sourceSlug: "project-brief" }],
    sourceSlug: "project-brief",
  };
  const repos = fakeRepos({
    experiences: {
      list: () => Promise.resolve([jwx, role]),
      getBySlug: (slug) => Promise.resolve([jwx, role].find((item) => item.slug === slug) ?? null),
    },
    projects: { list: () => Promise.resolve([site]), getBySlug: () => Promise.resolve(site) },
    skills: { list: () => Promise.resolve(categorySkills) },
  });

  interface SkillHit {
    kind: string;
    skill: string;
    category: string;
    experienceSlug?: string;
    projectSlug?: string;
    sourceSlug: string;
  }
  const search = async (query: string) => {
    const result = await run("search_cv", { query }, repos);
    if (!result.ok) throw new Error("expected a result");
    return result.data as SkillHit[];
  };

  it("finds the skills of a category, so a question about cloud tools finds AWS and Vercel", async () => {
    const names = (await search("cloud")).map((hit) => hit.skill);
    expect(names).toEqual(expect.arrayContaining(["Amazon Web Services (AWS)", "Vercel"]));
  });

  it("names the category of every skill hit, so the model can tell why it matched", async () => {
    const aws = (await search("cloud")).find((hit) => hit.skill === "Amazon Web Services (AWS)");
    expect(aws).toMatchObject({
      kind: "skill",
      category: "cloud",
      experienceSlug: "softelligence",
      company: "Softelligence",
      sourceSlug: "skills-matrix",
    });
  });

  it("reads a category written with spaces as the same category", async () => {
    const names = (await search("testing and tooling")).map((hit) => hit.skill);
    expect(names).toEqual(["Vitest"]);
  });

  it("gives one hit per use when both the name and the category match", async () => {
    const cloudRun = (await search("cloud")).filter((hit) => hit.skill === "Cloud Run");
    expect(cloudRun).toHaveLength(1);
  });

  it("finds a skill used only in a personal project, with the project and its source", async () => {
    expect(await search("vercel")).toEqual([
      {
        kind: "skill",
        projectSlug: "portfolio",
        project: "Portfolio",
        skill: "Vercel",
        category: "cloud",
        sourceSlug: "project-brief",
      },
    ]);
  });

  it("still finds nothing for a technology the CV does not mention", async () => {
    expect(await search("kubernetes")).toEqual([]);
  });
});

describe("search_cv, how a query matches the text", () => {
  // Fictitious: a role with an AI highlight and a word that merely contains "ai", and a project built spec-driven.
  const role: Experience = {
    ...jwx,
    highlights: [
      ...jwx.highlights,
      {
        body: "Delivered feature work through a spec-driven workflow with Claude AI.",
        ownership: "owned",
        featured: null,
        phaseSlug: null,
        sourceSlug: "cv",
      },
      {
        body: "Campaign and inventory tooling.",
        ownership: "contributed",
        featured: null,
        phaseSlug: null,
        sourceSlug: "cv",
      },
    ],
  };
  const site: Project = {
    slug: "portfolio",
    name: "Portfolio",
    summary: "A personal site.",
    period: period("2026-10", null),
    releasedOn: "2026-11",
    offlineSince: null,
    links: { website: null, repository: null, archive: null, mobileApp: null },
    highlights: [
      {
        body: "Built it spec-driven with Claude Code.",
        featured: null,
        sourceSlug: "project-brief",
      },
    ],
    skills: [],
    sourceSlug: "project-brief",
  };
  const repos = fakeRepos({
    experiences: {
      list: () => Promise.resolve([role]),
      getBySlug: () => Promise.resolve(role),
    },
    projects: { list: () => Promise.resolve([site]), getBySlug: () => Promise.resolve(site) },
  });

  const texts = async (query: string) => {
    const result = await run("search_cv", { query }, repos);
    if (!result.ok) throw new Error("expected a result");
    return (result.data as { text?: string }[]).flatMap((hit) => (hit.text ? [hit.text] : []));
  };

  it.each([["spec driven"], ["spec-driven"], ["spec  driven"], ["Spec Driven"]])(
    "treats %j like the hyphenated word in the CV",
    async (query) => {
      expect(await texts(query)).toEqual([
        "Delivered feature work through a spec-driven workflow with Claude AI.",
        "Built it spec-driven with Claude Code.",
      ]);
    },
  );

  it("matches a short term only at the start of a word, so AI does not find Campaign", async () => {
    const found = await texts("AI");
    expect(found).toEqual(
      expect.arrayContaining([
        "Shipped the AI media transformation build-out.",
        "Delivered feature work through a spec-driven workflow with Claude AI.",
      ]),
    );
    expect(found).not.toContain("Campaign and inventory tooling.");
  });

  it("still finds a longer word from its beginning", async () => {
    expect(await texts("transform")).toEqual(["Shipped the AI media transformation build-out."]);
  });

  it("lets a query of three or more words miss one, as a visitor adds words the CV does not use", async () => {
    // "development" is not in the highlight: the other two words are enough.
    expect(await texts("spec driven development")).toEqual([
      "Delivered feature work through a spec-driven workflow with Claude AI.",
      "Built it spec-driven with Claude Code.",
    ]);
  });

  it("needs every word of a shorter query", async () => {
    // Each word is in some highlight, but no highlight has both.
    expect(await texts("Claude media")).toEqual([]);
  });

  it("does not let a long query match on a single word", async () => {
    expect(await texts("spec banana kiwi")).toEqual([]);
  });

  it("puts the hits that match more of the query first", async () => {
    // The project's highlight has all four words, the role's has three: the project comes first.
    expect(await texts("spec driven claude code")).toEqual([
      "Built it spec-driven with Claude Code.",
      "Delivered feature work through a spec-driven workflow with Claude AI.",
    ]);
  });

  // "billing system" found nothing in the chat's evaluation (2026-12-15): "system" is in no text of the CV, and both
  // words were needed, so the answer was "A billing system is not in the CV" about work he owned.
  it.each([["AI tools"], ["experience with AI"], ["the AI skills"], ["AI system"], ["AI systems"]])(
    "ignores the generic words of %j, so it searches like AI",
    async (query) => {
      expect(await texts(query)).toEqual(await texts("AI"));
    },
  );

  it("needs the remaining words once the generic ones are dropped", async () => {
    // "experience" and "with" are dropped; "Claude Code" is only in the project's highlight.
    expect(await texts("experience with Claude Code")).toEqual([
      "Built it spec-driven with Claude Code.",
    ]);
  });

  it("searches a query made only of generic words as it is", async () => {
    expect(await texts("tool")).toEqual(["Campaign and inventory tooling."]);
  });

  it("finds a highlight of a personal project, marked owned, with the project and its source", async () => {
    const result = await run("search_cv", { query: "Claude Code" }, repos);
    expect(result).toEqual({
      ok: true,
      data: [
        {
          kind: "highlight",
          projectSlug: "portfolio",
          project: "Portfolio",
          ownership: "owned",
          text: "Built it spec-driven with Claude Code.",
          sourceSlug: "project-brief",
        },
      ],
    });
  });
});

// 2026-12-07: on the real CV "ReactJS", "NodeJS" and "NextJS" found nothing, though the CV names React.js, Node.js and
// Next.js. "TS" and "SCSS" are the domain's aliases since 2026-12-12 ("search_cv, other names and related skills").
describe("wordPattern", () => {
  it.each([
    ["reactjs", "React.js", true],
    ["react.js", "React.js", true],
    ["nodejs", "Node.js", true],
    ["nextjs", "Next.js", true],
    ["angularjs", "AngularJS", true],
    ["angularjs", "Angular", false],
    ["ts", "Testing", false],
    ["html5", "HTML", true],
    ["css3", "CSS", true],
    ["vue3", "React", false],
    ["es6", "ESLint", false],
    ["react", "Preact", false],
    [".net", "ASP.NET", true],
    ["c++", "C++", true],
  ])("reads %s as matching %s: %s", (word, text, matches) => {
    expect(wordPattern(word).test(text.toLowerCase())).toBe(matches);
  });
});

// 2026-12-12: the chat reads the owner's lists as job match does (`technologiesIn`): another name is the CV's skill,
// and a technology the CV does not name comes back with the CV skills that do the same job.
describe("search_cv, other names and related skills", () => {
  const named: Skill[] = [
    ...skills,
    { slug: "apollo-graphql", name: "Apollo GraphQL", category: "frontend", sourceSlug: "cv" },
    { slug: "typescript", name: "TypeScript", category: "frontend", sourceSlug: "cv" },
    { slug: "javascript", name: "JavaScript", category: "frontend", sourceSlug: "cv" },
    { slug: "sass", name: "Sass", category: "frontend", sourceSlug: "cv" },
    { slug: "tanstack-query", name: "TanStack Query", category: "frontend", sourceSlug: "cv" },
    { slug: "playwright", name: "Playwright", category: "testing-and-tooling", sourceSlug: "cv" },
  ];
  const role: Experience = {
    ...earlier,
    skills: [
      ...earlier.skills,
      ...["typescript", "javascript", "sass", "tanstack-query", "playwright", "apollo-graphql"].map(
        (skillSlug) => ({
          skillSlug,
          phaseSlug: null,
          contextNote: null,
          sourceSlug: "cv",
        }),
      ),
    ],
  };
  const repos = fakeRepos({
    experiences: { list: () => Promise.resolve([role]), getBySlug: () => Promise.resolve(role) },
    skills: { list: () => Promise.resolve(named) },
  });

  interface Hit {
    kind: string;
    skill?: string;
    technology?: string;
    similarSkills?: string[];
  }
  const search = async (query: string) => {
    const result = await run("search_cv", { query }, repos);
    if (!result.ok) throw new Error("expected a result");
    return result.data as Hit[];
  };
  const skillNames = async (query: string) =>
    (await search(query)).flatMap((hit) => (hit.kind === "skill" && hit.skill ? [hit.skill] : []));

  it.each([
    ["TS", "TypeScript"],
    ["ts", "TypeScript"],
    ["JS", "JavaScript"],
    ["SCSS", "Sass"],
    ["React Query", "TanStack Query"],
    ["react-query", "TanStack Query"],
  ])("finds %s by the CV's name, %s", async (query, skill) => {
    expect(await skillNames(query)).toContain(skill);
  });

  it("says first that another name is the CV's skill, then gives the skill's hits", async () => {
    const hits = await search("React Query");
    expect(hits[0]).toEqual({ kind: "alias", technology: "React Query", skill: "TanStack Query" });
    expect(hits.slice(1)).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: "skill", skill: "TanStack Query" })]),
    );
  });

  it("says nothing of other names for a query that uses the CV's own", async () => {
    expect((await search("TanStack Query")).map(({ kind }) => kind)).not.toContain("alias");
  });

  it("finds both skills of a query that names two by other names", async () => {
    expect(await skillNames("TS/JS")).toEqual(expect.arrayContaining(["TypeScript", "JavaScript"]));
  });

  it("still finds what the query itself names beside another name", async () => {
    expect(await skillNames("React and TS")).toEqual(
      expect.arrayContaining(["React", "TypeScript"]),
    );
  });

  it("ranks a hit by the best of the query and the CV's name, so the CV's full name comes first", async () => {
    // Fictitious: a highlight that says only "Apollo". "Apollo" is another name for Apollo GraphQL: the skill matches
    // both of the CV name's words, the highlight one, so the skill comes first though the highlight is listed first.
    const withHighlight = fakeRepos({
      experiences: {
        list: () =>
          Promise.resolve([
            {
              ...role,
              highlights: [
                {
                  body: "Built the Apollo cache.",
                  ownership: "owned" as const,
                  featured: null,
                  phaseSlug: null,
                  sourceSlug: "cv",
                },
              ],
            },
          ]),
        getBySlug: () => Promise.resolve(role),
      },
      skills: { list: () => Promise.resolve(named) },
    });
    const result = await run("search_cv", { query: "Apollo" }, withHighlight);
    if (!result.ok) throw new Error("expected a result");
    expect(result.data).toMatchObject([
      { kind: "alias", technology: "Apollo Client", skill: "Apollo GraphQL" },
      { kind: "skill", skill: "Apollo GraphQL" },
      { kind: "highlight", text: "Built the Apollo cache." },
    ]);
  });

  it("searches a query that names one skill as it always did: every word of a short query", async () => {
    expect(await search("React banana")).toEqual([]);
  });

  it("names the CV skills that do the job of a technology the CV does not name, before any hit", async () => {
    expect(await search("Vue")).toEqual([
      { kind: "related", technology: "Vue.js", similarSkills: ["React", "Angular"] },
    ]);
  });

  it.each([["vue"], ["VueJS"], ["vue.js"], ["Vue 3"], ["experience with Vue.js"]])(
    "reads %j as Vue.js",
    async (query) => {
      expect((await search(query))[0]).toMatchObject({ kind: "related", technology: "Vue.js" });
    },
  );

  it("gives each related technology its own entry, and the CV's hits after them", async () => {
    const hits = await search("Cypress and Vue");
    expect(hits.slice(0, 2)).toEqual([
      { kind: "related", technology: "Cypress", similarSkills: ["Playwright"] },
      { kind: "related", technology: "Vue.js", similarSkills: ["React", "Angular"] },
    ]);
  });

  it("keeps the CV's own hits beside a related technology", async () => {
    const hits = await search("React or Vue");
    expect(hits[0]).toMatchObject({ kind: "related", technology: "Vue.js" });
    expect(hits.slice(1)).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: "skill", skill: "React" })]),
    );
  });

  it("names no related skill for a technology with no equivalent in the CV", async () => {
    expect(await search("Docker")).toEqual([]);
  });

  it("names no related skill when the CV has none of the skills that do the job", async () => {
    // Fictitious: the CV without React and Angular has nothing that does Vue's job.
    const bare = fakeRepos({
      experiences: { list: () => Promise.resolve([role]), getBySlug: () => Promise.resolve(role) },
      skills: {
        list: () =>
          Promise.resolve(named.filter(({ slug }) => slug !== "react" && slug !== "angular")),
      },
    });
    expect(await run("search_cv", { query: "Vue" }, bare)).toEqual({ ok: true, data: [] });
  });

  // 2026-12-12, on the real CV: the search matches a word by its start, so "Java" found JavaScript, "Chai" a "chain"
  // and "Gemini Code Assist" Claude Code. A technology the lists know the CV lacks is never searched in its text.
  describe("a technology the CV lacks is not searched in the CV's text", () => {
    const lacking = fakeRepos({
      experiences: {
        list: () =>
          Promise.resolve([
            {
              ...role,
              highlights: [
                {
                  body: "Built the release tooling.",
                  ownership: "owned" as const,
                  featured: null,
                  phaseSlug: null,
                  sourceSlug: "cv",
                },
                {
                  body: "Made the release a chain of checks.",
                  ownership: "owned" as const,
                  featured: null,
                  phaseSlug: null,
                  sourceSlug: "cv",
                },
              ],
            },
          ]),
        getBySlug: () => Promise.resolve(role),
      },
      skills: {
        list: () =>
          Promise.resolve([
            ...named,
            {
              slug: "claude-code",
              name: "Claude Code",
              category: "ai-assisted-development",
              sourceSlug: "cv",
            },
            { slug: "vitest", name: "Vitest", category: "testing-and-tooling", sourceSlug: "cv" },
          ]),
      },
    });
    const kinds = async (query: string) => {
      const result = await run("search_cv", { query }, lacking);
      if (!result.ok) throw new Error("expected a result");
      return (result.data as Hit[]).map(
        (hit) => `${hit.kind}:${hit.skill ?? hit.technology ?? ""}`,
      );
    };

    it.each([["Java"], ["java"], ["Java 17"], ["experience with Java"]])(
      "finds nothing for %j, not JavaScript",
      async (query) => {
        expect(await kinds(query)).toEqual([]);
      },
    );

    it.each([
      ["Chai", ["related:Chai"]],
      ["Gemini Code Assist", ["related:Gemini Code Assist"]],
    ])(
      "names only the similar skills for %j, never a record its words start",
      async (query, expected) => {
        expect(await kinds(query)).toEqual(expected);
      },
    );

    it("searches nothing when only generic words are left beside it", async () => {
      // "tool" alone would find "tooling": a query of generic words is searched as it is.
      expect(await kinds("Java tool")).toEqual([]);
      expect(await kinds("tool")).toContain("highlight:");
    });

    it("takes out a technology's longest name first, so no CV skill is left from it", async () => {
      // "Testing Library" is listed first; taken out first, it would leave "React" of "React Testing Library".
      expect(await kinds("React Testing Library")).toEqual(["related:Testing Library"]);
    });

    it("still searches the rest of the query", async () => {
      const found = await kinds("Java and TypeScript");
      expect(found).toContain("skill:TypeScript");
      expect(found).not.toContain("skill:JavaScript");
    });

    it("searches a query that names no listed technology as it is, by the start of its words", async () => {
      expect(await kinds("chain")).toEqual(["highlight:"]);
    });
  });

  it("reads a word that only contains a technology's name as plain text", async () => {
    expect(await search("value")).toEqual([]);
  });
});
