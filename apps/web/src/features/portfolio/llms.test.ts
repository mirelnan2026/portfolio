import type { CaseStudy, Experience, Profile, Skill } from "@mirelnan/domain";
import { describe, expect, it } from "vitest";
import { llmsTxt, siteSummary } from "./llms";

const profile = {
  name: "Jane Doe",
  headline: "Frontend Engineer · Accessible interfaces",
  intro: "Builds web applications.",
  summary: "Builds web applications. Lives in Bucharest.",
  location: "Bucharest, Romania",
  availability: "Open to remote",
  email: "jane@example.com",
  linkedinUrl: "https://www.linkedin.com/in/jane-doe",
  competencies: [],
  interests: [],
  sourceSlug: "cv",
} satisfies Profile;

const experience = {
  company: "Example Corp",
  role: "Frontend Engineer",
  period: { start: "2022-03", end: "2024-10" },
  highlights: [
    { body: "Owned billing.", ownership: "owned" },
    { body: "Built features.", ownership: "contributed" },
  ],
} as unknown as Experience;

const caseStudy = {
  slug: "a-story",
  title: "A story",
  context: "Context.",
  approach: "Approach.",
  outcome: "Outcome.",
  whatItShows: "What it shows.",
} as unknown as CaseStudy;

describe("llmsTxt", () => {
  const text = llmsTxt({
    profile,
    experiences: [experience],
    skills: [{ slug: "angular", name: "Angular", months: 123, roles: [], projects: [], notes: [] }],
    caseStudies: [caseStudy],
    workflow: [{ slug: "specify", title: "Specify", body: "I write it.", sourceSlug: "cv" }],
    education: [],
    languages: [],
    url: "https://example.com",
  });

  it("starts with the name and the summary in the llms.txt shape", () => {
    expect(
      text.startsWith(
        "# Jane Doe\n\n> Frontend Engineer · Accessible interfaces\n\nBuilds web applications. Lives in Bucharest.",
      ),
    ).toBe(true);
  });

  it("marks only owned highlights as owned", () => {
    expect(text).toContain("- Owned billing. (owned)");
    expect(text).toContain("- Built features.\n");
  });

  it("states skills in words and links case studies to the page", () => {
    expect(text).toContain("- Angular: over 10 years");
    expect(text).toContain("### [A story](https://example.com/#case-study-a-story)");
  });
});

describe("siteSummary", () => {
  // Thirteen skills, all used in one role: the summary states the page's top twelve, in the CV's ranking.
  const skills: Skill[] = Array.from({ length: 13 }, (_, index) => ({
    slug: `skill-${String(index + 1)}`,
    name: `Skill ${String(index + 1)}`,
    category: "frontend",
    sourceSlug: "cv",
  }));
  const role: Experience = {
    slug: "example-corp",
    company: "Example Corp",
    role: "Frontend Engineer",
    employmentType: "full-time",
    workMode: "remote",
    location: null,
    period: { start: "2020-01", end: null },
    phases: [],
    highlights: [],
    skills: skills.map(({ slug }) => ({
      skillSlug: slug,
      phaseSlug: null,
      contextNote: null,
      sourceSlug: "cv",
    })),
    products: [],
    sourceSlug: "cv",
  };
  const records = {
    profile,
    experiences: [role],
    projects: [],
    skills,
    caseStudies: [],
    workflow: [],
    education: [],
    languages: [],
  };

  it("states the top twelve skills, with their tenure up to the month it is given", () => {
    const text = siteSummary(records, "2026-02", "https://example.com");
    expect(text).toContain("- Skill 1: over 6 years");
    expect(text).toContain("- Skill 12: over 6 years");
    expect(text).not.toContain("Skill 13");
    expect(siteSummary(records, "2027-02", "https://example.com")).toContain(
      "- Skill 1: over 7 years",
    );
  });
});
