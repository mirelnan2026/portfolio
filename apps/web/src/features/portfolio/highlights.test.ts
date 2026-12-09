import type { CaseStudy, Experience, Project } from "@mirelnan/domain";
import { describe, expect, it } from "vitest";
import { highlightCards } from "./highlights";

const experience = {
  slug: "example-corp",
  company: "Example Corp",
  role: "Frontend Engineer",
  employmentType: "contract",
  workMode: "remote",
  location: null,
  period: { start: "2022-03", end: "2024-10" },
  phases: [
    {
      slug: "second-product",
      title: "Second product",
      period: { start: "2024-01", end: "2024-10" },
      industrySlug: "example-industry",
      summary: "The second product.",
      sourceSlug: "cv",
    },
  ],
  highlights: [
    {
      body: "Built the first product.",
      ownership: "contributed",
      featured: { title: "First product", rank: 2 },
      phaseSlug: null,
      sourceSlug: "cv",
    },
    {
      body: "Fixed a bug.",
      ownership: "contributed",
      featured: null,
      phaseSlug: null,
      sourceSlug: "cv",
    },
    {
      body: "Owned the second product.",
      ownership: "owned",
      featured: { title: "Second product", rank: 1 },
      phaseSlug: "second-product",
      sourceSlug: "cv",
    },
  ],
  skills: [],
  products: [],
  sourceSlug: "cv",
} satisfies Experience;

const project = {
  slug: "a-project",
  name: "example.dev",
  summary: "A site.",
  period: { start: "2026-06", end: null },
  releasedOn: "2026-11",
  offlineSince: null,
  links: { website: null, repository: null, archive: null, mobileApp: null },
  highlights: [
    {
      body: "Built the AI features.",
      featured: { title: "AI features", rank: 3 },
      sourceSlug: "a-brief",
    },
    { body: "Wrote the tests.", featured: null, sourceSlug: "a-brief" },
  ],
  skills: [],
  sourceSlug: "a-brief",
} satisfies Project;

function story(slug: string, about: CaseStudy["about"]): CaseStudy {
  return {
    slug,
    title: "A story",
    context: "Context.",
    approach: "Approach.",
    outcome: "Outcome.",
    whatItShows: "What it shows.",
    about,
    url: null,
    skillSlugs: [],
    sourceSlug: "a-brief",
  };
}

describe("highlightCards", () => {
  it("keeps only featured highlights, in rank order, with the phase's years when there is a phase", () => {
    expect(highlightCards([experience], [], [])).toEqual([
      {
        title: "Second product",
        body: "Owned the second product.",
        owned: true,
        place: "Example Corp, 2024",
        href: "#experience-example-corp",
      },
      {
        title: "First product",
        body: "Built the first product.",
        owned: false,
        place: "Example Corp, 2022–2024",
        href: "#experience-example-corp",
      },
    ]);
  });

  // Owner decision, 2026-12-09: a project's card names the project as a personal project, never the "Owned" pill
  // (which contrasts owned with contributed client work), and links to the project's case study.
  it("ranks a project's featured highlight among the roles', as a personal project linked to its case study", () => {
    const cards = highlightCards(
      [experience],
      [project],
      [
        story("a-role-story", {
          kind: "experience",
          experienceSlug: "example-corp",
          phaseSlug: null,
        }),
        story("about-the-site", { kind: "project", projectSlug: "a-project" }),
      ],
    );
    expect(cards.map(({ title }) => title)).toEqual([
      "Second product",
      "First product",
      "AI features",
    ]);
    expect(cards[2]).toEqual({
      title: "AI features",
      body: "Built the AI features.",
      owned: false,
      place: "example.dev · Personal project · 2026–present",
      href: "#case-study-about-the-site",
    });
  });

  it("leaves a project's card without a link when no case study is about that project", () => {
    const [card] = highlightCards(
      [],
      [project],
      [story("another-project", { kind: "project", projectSlug: "another-project" })],
    );
    expect(card?.href).toBeNull();
    expect(card?.place).toBe("example.dev · Personal project · 2026–present");
  });
});
