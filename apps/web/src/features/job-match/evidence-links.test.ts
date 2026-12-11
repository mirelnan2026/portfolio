import type { EvidenceView } from "@mirelnan/ai";
import { describe, expect, it } from "vitest";
import { homePageHref } from "@/lib/home-page-href";
import { evidenceHref, shownEvidence } from "./evidence-links";

describe("evidenceHref", () => {
  it.each([
    ["career", "/#experience"],
    ["skill:react", "/?skill=react#skills"],
    ["highlight:jwp-connatix:3", "/#experience-jwp-connatix"],
    ["phase:jwp-connatix:content-management-suite", "/#experience-jwp-connatix"],
    ["case-study:upgrade-sequencing", "/#case-study-upgrade-sequencing"],
    ["language:en", "/#languages"],
    ["education:bachelor-of-science", "/#education"],
  ])("links %s to %s", (id, href) => {
    expect(evidenceHref(id)).toBe(href);
  });

  it.each([
    ["career"],
    ["skill:react"],
    ["skill:ci-cd"],
    ["highlight:jwp-connatix:3"],
    ["phase:jwp-connatix:content-management-suite"],
    ["case-study:upgrade-sequencing"],
    ["language:en"],
    ["education:bachelor-of-science"],
  ])("builds %s a link the page accepts (the client drops any other shape)", (id) => {
    expect(evidenceHref(id)).toMatch(homePageHref);
  });

  it.each([["project-highlight:portfolio:0"], ["product:jwx-portal"], [""]])(
    "gives %j no link: the page has no place for it",
    (id) => {
      expect(evidenceHref(id)).toBeNull();
    },
  );
});

describe("shownEvidence", () => {
  const views = new Map<string, EvidenceView>([
    ["skill:react", { label: "React", context: "4 years", ownership: null }],
    [
      "highlight:jwp-connatix:0",
      {
        label: "Built metering and billing.",
        context: "JWP Connatix · 2023–2026",
        ownership: "owned",
      },
    ],
  ]);

  it("shows each cited id with its view and link, in the order cited", () => {
    expect(shownEvidence(["highlight:jwp-connatix:0", "skill:react"], views)).toEqual([
      {
        id: "highlight:jwp-connatix:0",
        label: "Built metering and billing.",
        context: "JWP Connatix · 2023–2026",
        ownership: "owned",
        href: "/#experience-jwp-connatix",
      },
      {
        id: "skill:react",
        label: "React",
        context: "4 years",
        ownership: null,
        href: "/?skill=react#skills",
      },
    ]);
  });

  it("leaves out an id with no view rather than showing it bare", () => {
    expect(shownEvidence(["skill:vue", "skill:react"], views).map(({ id }) => id)).toEqual([
      "skill:react",
    ]);
  });

  it("shows nothing for a Missing match", () => {
    expect(shownEvidence([], views)).toEqual([]);
  });
});
