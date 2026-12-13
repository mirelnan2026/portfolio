import type {
  CaseStudy,
  Education,
  Experience,
  Industry,
  Language,
  Project,
  Skill,
} from "@mirelnan/domain";
import { describe, expect, it } from "vitest";
import { skillsOf } from "./check-match";
import {
  buildEvidence,
  careerEvidenceId,
  type EvidenceData,
  type EvidenceRepositories,
  loadEvidence,
} from "./evidence";

const period = (start: string, end: string | null) => ({ start, end });
const now = "2026-12";

const skill = (slug: string, name: string, category: Skill["category"] = "frontend"): Skill => ({
  slug,
  name,
  category,
  sourceSlug: "cv",
});

const jwx: Experience = {
  slug: "jwp-connatix",
  company: "JWP Connatix",
  role: "Senior Frontend Engineer",
  employmentType: "contract",
  workMode: "remote",
  location: null,
  period: period("2023-03", "2026-10"),
  phases: [
    {
      slug: "content-management-suite",
      title: "Content management suite",
      period: period("2023-03", "2024-12"),
      industrySlug: "video-content-management",
      summary: "A content management suite.",
      sourceSlug: "jwx-brief",
    },
  ],
  highlights: [
    {
      body: "Built metering and billing.",
      ownership: "owned",
      featured: null,
      phaseSlug: null,
      sourceSlug: "cv",
    },
    {
      body: "Shipped the AI media transformation build-out.",
      ownership: "contributed",
      featured: null,
      phaseSlug: "content-management-suite",
      sourceSlug: "jwx-brief",
    },
  ],
  skills: [
    { skillSlug: "react", phaseSlug: null, contextNote: null, sourceSlug: "cv" },
    {
      skillSlug: "ngxs",
      phaseSlug: "content-management-suite",
      contextNote: null,
      sourceSlug: "cv",
    },
  ],
  products: [{ productSlug: "jwx-portal", phaseSlug: null }],
  sourceSlug: "cv",
};

const earlier: Experience = {
  ...jwx,
  slug: "softelligence",
  company: "Softelligence",
  role: "Full Stack Developer",
  period: period("2016-07", "2017-12"),
  phases: [],
  highlights: [],
  skills: [{ skillSlug: "react", phaseSlug: null, contextNote: null, sourceSlug: "cv" }],
  products: [],
};

const portfolio: Project = {
  slug: "portfolio",
  name: "Portfolio",
  summary: "A personal site.",
  period: period("2026-10", null),
  releasedOn: "2026-11",
  offlineSince: null,
  links: { website: null, repository: null, archive: null, mobileApp: null },
  highlights: [
    { body: "Built a grounded CV chat.", featured: null, sourceSlug: "portfolio-brief" },
  ],
  skills: [
    { skillSlug: "nextjs", contextNote: null, sourceSlug: "portfolio-brief" },
    { skillSlug: "react", contextNote: null, sourceSlug: "portfolio-brief" },
  ],
  sourceSlug: "portfolio-brief",
};

const billing: CaseStudy = {
  slug: "billing-correctness",
  title: "Correcting billed figures",
  context: "Figures drifted.",
  approach: "Reconciled the sources.",
  outcome: "Figures matched.",
  whatItShows: "Care with data correctness.",
  about: { kind: "experience", experienceSlug: "jwp-connatix", phaseSlug: null },
  url: null,
  skillSlugs: [],
  sourceSlug: "jwx-brief",
};

const english: Language = {
  code: "en",
  name: "English",
  proficiency: "Professional working proficiency",
  cefrLevel: "C1",
  sourceSlug: "cv",
};

const romanian: Language = {
  code: "ro",
  name: "Romanian",
  proficiency: "Native speaker",
  cefrLevel: null,
  sourceSlug: "cv",
};

const degree: Education = {
  slug: "bachelor-of-science",
  degree: "Bachelor of Science in Computer Science",
  institution: "A University",
  location: "Bucharest",
  startYear: 2004,
  endYear: 2008,
  sourceSlug: "cv",
};

const industries: Industry[] = [
  { slug: "video-content-management", name: "Video content management" },
];

const data: EvidenceData = {
  experiences: [jwx, earlier],
  projects: [portfolio],
  skills: [
    skill("react", "React"),
    skill("ngxs", "NGXS"),
    skill("nextjs", "Next.js"),
    skill("cobol", "COBOL", "backend-and-data"),
  ],
  caseStudies: [billing],
  languages: [english, romanian],
  education: [degree],
  industries,
};

const evidence = buildEvidence(data, now);
const textOf = (id: string) => evidence.items.find((item) => item.id === id)?.text;

describe("buildEvidence", () => {
  it("lists every record once, in a fixed order, with ids built from the data", () => {
    expect(evidence.items.map(({ id }) => id)).toEqual([
      careerEvidenceId,
      "skill:react",
      "skill:ngxs",
      "skill:nextjs",
      "highlight:jwp-connatix:0",
      "highlight:jwp-connatix:1",
      "phase:jwp-connatix:content-management-suite",
      "project-highlight:portfolio:0",
      "case-study:billing-correctness",
      "language:en",
      "language:ro",
      "education:bachelor-of-science",
    ]);
  });

  it("gives no id twice", () => {
    const ids = evidence.items.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("leaves out a skill nothing uses: there is no evidence for it", () => {
    expect(textOf("skill:cobol")).toBeUndefined();
    expect(evidence.skillMonths.has("cobol")).toBe(false);
  });

  it("says how long a skill was used, never more than the months give, and where", () => {
    // React: 2016-07..2017-12 (18) + 2023-03..2026-10 (44) + the project's 2026-10..2026-12 overlapping by one month (2).
    expect(evidence.skillMonths.get("react")).toBe(64);
    expect(textOf("skill:react")).toBe(
      "React (frontend): used more than 5 years, in roles at JWP Connatix, Softelligence; in personal projects: Portfolio.",
    );
  });

  it("counts a skill linked to a phase for the phase's months only", () => {
    expect(evidence.skillMonths.get("ngxs")).toBe(22);
    expect(textOf("skill:ngxs")).toBe(
      "NGXS (frontend): used more than 1 year, in roles at JWP Connatix.",
    );
  });

  it("says when a skill was used only in personal projects, so the match can tell it from a role", () => {
    expect(textOf("skill:nextjs")).toBe(
      "Next.js (frontend): used less than a year, only in personal projects: Portfolio.",
    );
  });

  it("counts the career from the roles only, each month once", () => {
    // 18 + 44 months; the personal project is not professional experience.
    expect(evidence.careerMonths).toBe(62);
    expect(textOf(careerEvidenceId)).toBe(
      "Professional experience: more than 5 years across 2 roles, since 2016.",
    );
  });

  it("says the career is ongoing when a role has no end", () => {
    const current = { ...earlier, period: period("2016-07", null) };
    const { items, careerMonths } = buildEvidence({ ...data, experiences: [current] }, now);
    expect(careerMonths).toBe(126);
    expect(items[0]?.text).toBe(
      "Professional experience: more than 10 years across 1 role, since 2016, ongoing.",
    );
  });

  it("has no career record without roles", () => {
    const { items, careerMonths } = buildEvidence({ ...data, experiences: [] }, now);
    expect(careerMonths).toBe(0);
    expect(items.some(({ id }) => id === careerEvidenceId)).toBe(false);
  });

  it("marks each highlight owned or contributed, with its role and, when it has one, its phase", () => {
    expect(textOf("highlight:jwp-connatix:0")).toBe(
      "JWP Connatix, Senior Frontend Engineer (2023–2026), owned: Built metering and billing.",
    );
    expect(textOf("highlight:jwp-connatix:1")).toBe(
      "JWP Connatix, Senior Frontend Engineer, Content management suite (2023–2024), contributed: Shipped the AI media transformation build-out.",
    );
  });

  it("numbers highlights by their position in the role, the same position the page links to", () => {
    const reordered = { ...jwx, highlights: [...jwx.highlights].reverse() };
    const { items } = buildEvidence({ ...data, experiences: [reordered] }, now);
    expect(items.find(({ id }) => id === "highlight:jwp-connatix:0")?.text).toContain(
      "contributed",
    );
  });

  it("marks a project highlight as a personal project, owned, with an ongoing period", () => {
    expect(textOf("project-highlight:portfolio:0")).toBe(
      "Portfolio, personal project (2026–present), owned: Built a grounded CV chat.",
    );
  });

  it("names a case study's subject: the company, or the project as personal", () => {
    expect(textOf("case-study:billing-correctness")).toBe(
      'Case study "Correcting billed figures" (JWP Connatix): Care with data correctness.',
    );
    const own: CaseStudy = {
      ...billing,
      slug: "this-portfolio",
      about: { kind: "project", projectSlug: "portfolio" },
    };
    const { items } = buildEvidence({ ...data, caseStudies: [own] }, now);
    expect(items.find(({ id }) => id === "case-study:this-portfolio")?.text).toContain(
      "(Portfolio, personal project)",
    );
  });

  it("gives the model a language's CEFR level, its proficiency only when the CV has no level", () => {
    expect(textOf("language:en")).toBe("English: C1 (fluent).");
    expect(textOf("language:ro")).toBe("Romanian: Native speaker.");
  });

  it.each([
    ["C2", "German: C2 (fluent)."],
    ["B2", "German: B2."],
    ["A1", "German: A1."],
  ] as const)("calls %s fluent only from C1 up", (cefrLevel, text) => {
    const german: Language = { ...english, code: "de", name: "German", cefrLevel };
    const { items } = buildEvidence({ ...data, languages: [german] }, now);
    expect(items.find(({ id }) => id === "language:de")?.text).toBe(text);
  });

  it("keeps each language's level for the language check: the CEFR level, or native", () => {
    expect(buildEvidence(data, now).languageLevels).toEqual(
      new Map([
        ["en", "C1"],
        ["ro", "native"],
      ]),
    );
  });

  it("keeps each degree's level and field for the degree check", () => {
    expect(buildEvidence(data, now).degrees).toEqual(
      new Map([
        ["bachelor-of-science", { level: "bachelor", fields: ["computer-science", "stem"] }],
      ]),
    );
  });

  it("gives education its years, one year when it started and ended in the same one", () => {
    expect(textOf("education:bachelor-of-science")).toBe(
      "Bachelor of Science in Computer Science, A University (2004–2008).",
    );
    const course = { ...degree, slug: "course", startYear: 2010, endYear: 2010 };
    const { items } = buildEvidence({ ...data, education: [course] }, now);
    expect(items.find(({ id }) => id === "education:course")?.text).toContain("(2010).");
  });

  it("writes one year for a period that starts and ends in the same year", () => {
    const short = { ...earlier, period: period("2017-02", "2017-11"), highlights: jwx.highlights };
    const { items } = buildEvidence({ ...data, experiences: [short] }, now);
    expect(items.find(({ id }) => id === "highlight:softelligence:0")?.text).toContain("(2017)");
  });

  it("gives each phase its role, years and industry by name, never its summary or an ownership", () => {
    expect(textOf("phase:jwp-connatix:content-management-suite")).toBe(
      "JWP Connatix, Senior Frontend Engineer, Content management suite (2023–2024), industry: Video content management.",
    );
    expect(textOf("phase:jwp-connatix:content-management-suite")).not.toMatch(/owned|contributed/);
  });

  it("lists a role without phases with no phase record", () => {
    expect(evidence.items.some(({ id }) => id.startsWith("phase:softelligence"))).toBe(false);
  });

  it("writes each skill's line so the match check reads its name back (the related skills match on it)", () => {
    const listed = evidence.items.filter(({ id }) => id.startsWith("skill:"));
    expect(skillsOf(evidence)).toEqual(
      listed.map(({ id }) => {
        const slug = id.slice("skill:".length);
        return { slug, name: data.skills.find((skill) => skill.slug === slug)?.name };
      }),
    );
    expect(listed.length).toBeGreaterThan(0);
  });

  it("never carries a product: products are site context only", () => {
    const all = evidence.items.map(({ text }) => text).join("\n");
    expect(all).not.toMatch(/jwx-portal|JWX Portal/i);
  });

  it("is empty for an empty CV", () => {
    const empty: EvidenceData = {
      experiences: [],
      projects: [],
      skills: [],
      caseStudies: [],
      languages: [],
      education: [],
      industries: [],
    };
    expect(buildEvidence(empty, now)).toEqual({
      items: [],
      skillMonths: new Map(),
      careerMonths: 0,
      languageLevels: new Map(),
      degrees: new Map(),
      views: new Map(),
    });
  });
});

describe("buildEvidence, what the page shows", () => {
  const viewOf = (id: string) => evidence.views.get(id);

  it("has a view for every id the model may cite, and for no other", () => {
    expect([...evidence.views.keys()]).toEqual(evidence.items.map(({ id }) => id));
  });

  it("shows the career with its tenure, as the chat says it", () => {
    expect(viewOf(careerEvidenceId)).toEqual({
      label: "Professional experience",
      context: "more than 5 years",
      ownership: null,
    });
  });

  it("shows a skill by its name and tenure, and says when only personal projects used it", () => {
    expect(viewOf("skill:ngxs")).toEqual({
      label: "NGXS",
      context: "more than 1 year",
      ownership: null,
    });
    expect(viewOf("skill:nextjs")).toEqual({
      label: "Next.js",
      context: "less than a year · personal projects only",
      ownership: null,
    });
  });

  it("shows a role's highlight in its own words, with its company, phase and years, and its ownership", () => {
    expect(viewOf("highlight:jwp-connatix:0")).toEqual({
      label: "Built metering and billing.",
      context: "JWP Connatix · 2023–2026",
      ownership: "owned",
    });
    expect(viewOf("highlight:jwp-connatix:1")).toEqual({
      label: "Shipped the AI media transformation build-out.",
      context: "JWP Connatix · Content management suite · 2023–2024",
      ownership: "contributed",
    });
  });

  it("shows a phase by its title, with its company, industry and years, and no ownership", () => {
    expect(viewOf("phase:jwp-connatix:content-management-suite")).toEqual({
      label: "Content management suite",
      context: "JWP Connatix · Video content management · 2023–2024",
      ownership: null,
    });
  });

  it("shows a project's highlight as a personal project, with no ownership label", () => {
    expect(viewOf("project-highlight:portfolio:0")).toEqual({
      label: "Built a grounded CV chat.",
      context: "Portfolio · Personal project · 2026–present",
      ownership: null,
    });
  });

  it("shows a case study by its title and subject", () => {
    expect(viewOf("case-study:billing-correctness")).toEqual({
      label: "Correcting billed figures",
      context: "Case study · JWP Connatix",
      ownership: null,
    });
    const aboutProject = buildEvidence(
      {
        ...data,
        caseStudies: [{ ...billing, about: { kind: "project", projectSlug: "portfolio" } }],
      },
      now,
    );
    expect(aboutProject.views.get("case-study:billing-correctness")?.context).toBe(
      "Case study · Portfolio · Personal project",
    );
  });

  it("shows a language with its level only when the CV has one, and a degree with its school and years", () => {
    expect(viewOf("language:en")?.context).toBe("Professional working proficiency (C1)");
    expect(viewOf("language:ro")?.context).toBe("Native speaker");
    expect(viewOf("education:bachelor-of-science")).toEqual({
      label: "Bachelor of Science in Computer Science",
      context: "A University · 2004–2008",
      ownership: null,
    });
  });
});

describe("loadEvidence", () => {
  /** Repositories that hand back the fixture's records, and count the reads. */
  function repositoriesOf(records: EvidenceData) {
    const reads: string[] = [];
    const port = <T>(name: string, items: readonly T[]) => ({
      list: () => {
        reads.push(name);
        return Promise.resolve([...items]);
      },
      getBySlug: () => Promise.resolve(null),
    });
    const repositories = {
      experiences: port("experiences", records.experiences),
      projects: port("projects", records.projects),
      skills: port("skills", records.skills),
      caseStudies: port("caseStudies", records.caseStudies),
      languages: port("languages", records.languages),
      education: port("education", records.education),
      industries: port("industries", records.industries),
    } as unknown as EvidenceRepositories;
    return { repositories, reads };
  }

  it("builds the same list as buildEvidence from the same records", async () => {
    const { repositories } = repositoriesOf(data);
    expect(await loadEvidence(repositories, now)).toEqual(buildEvidence(data, now));
  });

  it("reads each of the seven ports once, and nothing else", async () => {
    const { repositories, reads } = repositoriesOf(data);
    await loadEvidence(repositories, now);
    expect(reads.toSorted()).toEqual(
      [
        "caseStudies",
        "education",
        "experiences",
        "industries",
        "languages",
        "projects",
        "skills",
      ].toSorted(),
    );
  });
});
