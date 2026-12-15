import type { SourceCatalog } from "@mirelnan/ai";
import { describe, expect, it } from "vitest";
import { sourceLinks } from "./source-links";

// Fictitious records, shaped as the repositories return them.
const catalog: SourceCatalog = {
  experiences: [
    {
      slug: "jwp-connatix",
      company: "JWP Connatix",
      role: "Senior Frontend Engineer (Angular, React)",
    },
  ],
  skills: [{ slug: "angular", name: "Angular" }],
  caseStudies: [{ slug: "upgrade-sequencing", title: "Sequencing two risky upgrades" }],
};

describe("sourceLinks", () => {
  it("labels and links each kind of source to its place on the page", () => {
    expect(
      sourceLinks(
        ["experience:jwp-connatix", "skill:angular", "case-study:upgrade-sequencing", "workflow"],
        catalog,
      ),
    ).toEqual([
      {
        label: "JWP Connatix · Senior Frontend Engineer (Angular, React)",
        href: "/#experience-jwp-connatix",
      },
      // The shape the skill filter opens and scrolls to (CLAUDE.md, "Skill filter").
      { label: "Angular", href: "/?skill=angular#skills" },
      { label: "Sequencing two risky upgrades", href: "/#case-study-upgrade-sequencing" },
      { label: "How Mirel works", href: "/#how-i-work" },
    ]);
  });

  it("keeps the order it is given", () => {
    expect(
      sourceLinks(["skill:angular", "experience:jwp-connatix"], catalog).map((link) => link.label),
    ).toEqual(["Angular", "JWP Connatix · Senior Frontend Engineer (Angular, React)"]);
  });

  it("drops an id the catalog does not have, rather than linking to nothing", () => {
    expect(
      sourceLinks(["experience:sware", "skill:", "profile", "case-study:unknown"], catalog),
    ).toEqual([]);
  });

  it("drops an id without a kind, or a kind without a slug", () => {
    expect(
      sourceLinks(["experience", "skill", ":angular", "experience:", "angular"], catalog),
    ).toEqual([]);
  });

  it("gives nothing for no sources", () => {
    expect(sourceLinks([], catalog)).toEqual([]);
  });
});
