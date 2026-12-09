import type { MatchLevel } from "@mirelnan/ai";
import { describe, expect, it } from "vitest";
import type { InterviewItem, ResultRow } from "./contract";
import type { PageImportance } from "./coverage";
import { summarySentences } from "./summary";

function row(text: string, match: MatchLevel, years: ResultRow["years"] = null): ResultRow {
  return {
    text,
    kind: "technology",
    importance: "required",
    minMonths: years?.asked ?? null,
    match,
    years,
    evidence: [],
  };
}

const eu: InterviewItem = {
  text: "Authorisation to work in the EU",
  kind: "logistics",
  importance: "required",
};

/** The summary for rows given as `[row, importance]`, with nothing left for the interview unless given. */
function summary(pairs: [ResultRow, PageImportance][], forInterview: InterviewItem[] = []) {
  return summarySentences({
    rows: pairs.map(([item]) => item),
    importances: pairs.map(([, importance]) => importance),
    forInterview,
  });
}

describe("summarySentences", () => {
  it("writes the mock's example, sentence by sentence", () => {
    expect(
      summary(
        [
          [row("Building and maintaining a design system", "strong"), "high"],
          [row("5+ years of TypeScript", "strong", { asked: 60, shown: 96 }), "high"],
          [row("CI/CD", "strong"), "high"],
          [row("5+ years of React", "partial", { asked: 60, shown: 48 }), "high"],
          [row("Kubernetes", "missing"), "low"],
        ],
        [eu],
      ),
    ).toEqual([
      "The CV strongly covers 3 of the 4 most important requirements: “Building and maintaining a design system”, “5+ years of TypeScript” and “CI/CD”.",
      "It falls short on “5+ years of React”, showing fewer than the 5 years asked.",
      "“Kubernetes” is not in the CV, but marked as less important.",
      "“Authorisation to work in the EU” is left for the interview, since a CV cannot show it.",
    ]);
  });

  describe("the most important requirements", () => {
    it("counts from three as a number, and one of two as a share", () => {
      expect(
        summary([
          [row("A", "strong"), "high"],
          [row("B", "strong"), "high"],
          [row("C", "strong"), "high"],
        ])[0],
      ).toBe("The CV strongly covers all 3 most important requirements: “A”, “B” and “C”.");
      expect(
        summary([
          [row("A", "strong"), "high"],
          [row("B", "missing"), "high"],
        ])[0],
      ).toBe("The CV strongly covers 1 of the 2 most important requirements: “A”.");
      expect(
        summary([
          [row("A", "missing"), "high"],
          [row("B", "missing"), "high"],
          [row("C", "missing"), "high"],
        ])[0],
      ).toBe("The CV strongly covers none of the 3 most important requirements.");
    });

    it("says all of them when every one is Strong", () => {
      expect(
        summary([
          [row("A", "strong"), "high"],
          [row("B", "strong"), "high"],
        ]),
      ).toEqual(["The CV strongly covers both most important requirements: “A” and “B”."]);
    });

    it("says none of them when none is Strong, and names none", () => {
      expect(
        summary([
          [row("A", "missing"), "high"],
          [row("B", "missing"), "high"],
        ])[0],
      ).toBe("The CV strongly covers neither of the two most important requirements.");
    });

    it("speaks of the one most important requirement when there is one", () => {
      expect(summary([[row("A", "strong"), "high"]])).toEqual([
        "The CV strongly covers the most important requirement: “A”.",
      ]);
      expect(summary([[row("A", "missing"), "high"]])).toEqual([
        "The CV does not strongly cover the most important requirement.",
        "“A” is not in the CV.",
      ]);
    });

    it("names at most 3, then counts the rest", () => {
      const rows = ["A", "B", "C", "D", "E"].map(
        (text) => [row(text, "strong"), "high"] as [ResultRow, PageImportance],
      );
      expect(summary(rows)).toEqual([
        "The CV strongly covers all 5 most important requirements: “A”, “B”, “C” and 2 more.",
      ]);
    });

    it("writes no such sentence when nothing is High", () => {
      expect(summary([[row("A", "strong"), "medium"]])).toEqual([]);
    });
  });

  it.each([
    [["A", "B", "C"], "“A”, “B” and “C” are not in the CV."],
    [["A", "B", "C", "D"], "“A”, “B”, “C” and 1 more are not in the CV."],
  ])("lists %j as %s", (names, sentence) => {
    const pairs = names.map(
      (text) => [row(text, "missing"), "high"] as [ResultRow, PageImportance],
    );
    expect(summary(pairs)[1]).toBe(sentence);
  });

  describe("falling short", () => {
    it("says no years when exactly the years asked were shown", () => {
      expect(
        summary([[row("5+ years of React", "partial", { asked: 60, shown: 60 }), "high"]])[1],
      ).toBe("It falls short on “5+ years of React”.");
    });

    it("says a requirement was short without its years when none were shown, never inventing a count", () => {
      expect(
        summary([[row("5+ years of React", "partial", { asked: 60, shown: null }), "high"]])[1],
      ).toBe("It falls short on “5+ years of React”, without the 5 years asked.");
    });

    it("says the months asked as written", () => {
      expect(summary([[row("6 months of Go", "partial", { asked: 6, shown: 2 }), "high"]])[1]).toBe(
        "It falls short on “6 months of Go”, showing fewer than the 6 months asked.",
      );
    });

    it("says no years when the years are not why (judged Partial with the years met)", () => {
      expect(
        summary([[row("3+ years of Angular", "partial", { asked: 36, shown: 120 }), "high"]])[1],
      ).toBe("It falls short on “3+ years of Angular”.");
    });

    it("keeps each duration next to its own requirement in a list", () => {
      expect(
        summary([
          [row("Design systems", "partial"), "high"],
          [row("5+ years of React", "partial", { asked: 60, shown: 48 }), "high"],
          [row("2+ years of Vue", "partial", { asked: 24, shown: null }), "high"],
        ])[1],
      ).toBe(
        "It falls short on “Design systems”, “5+ years of React” (fewer than the 5 years asked) and “2+ years of Vue” (without the 2 years asked).",
      );
    });
  });

  describe("missing and less important", () => {
    it("agrees the verb with how many are named", () => {
      expect(
        summary([
          [row("A", "missing"), "high"],
          [row("B", "missing"), "high"],
        ])[1],
      ).toBe("“A” and “B” are not in the CV.");
    });

    it("says a less important Partial or Missing one is marked so, Medium and Low alike", () => {
      expect(
        summary([
          [row("A", "partial"), "medium"],
          [row("B", "partial"), "low"],
          [row("C", "missing"), "low"],
        ]),
      ).toEqual([
        "“A” and “B” are only partly covered, but marked as less important.",
        "“C” is not in the CV, but marked as less important.",
      ]);
    });

    it("never names a less important requirement that is Strong", () => {
      expect(
        summary([
          [row("GraphQL", "strong"), "low"],
          [row("A", "strong"), "high"],
        ]).join(" "),
      ).not.toContain("GraphQL");
    });
  });

  describe("what the coverage leaves out", () => {
    it("counts the requirements Not counted, without naming them", () => {
      expect(summary([[row("A", "missing"), "not-counted"]])).toEqual([
        "1 requirement is left out of the coverage.",
      ]);
      expect(
        summary([
          [row("A", "missing"), "not-counted"],
          [row("B", "strong"), "not-counted"],
        ]),
      ).toEqual(["2 requirements are left out of the coverage."]);
    });

    it("counts a row with no importance as Not counted", () => {
      expect(
        summarySentences({ rows: [row("A", "missing")], importances: [], forInterview: [] }),
      ).toEqual(["1 requirement is left out of the coverage."]);
    });

    it("leaves for the interview what a CV cannot show, agreeing the verb", () => {
      const driving = { ...eu, text: "A driving licence" };
      expect(summary([[row("A", "strong"), "high"]], [eu, driving]).at(-1)).toBe(
        "“Authorisation to work in the EU” and “A driving licence” are left for the interview, since a CV cannot show them.",
      );
    });
  });

  it("follows the importance: the same rows say something else when it changes", () => {
    const rows: ResultRow[] = [row("A", "strong"), row("Kubernetes", "missing")];
    const read = (importances: PageImportance[]) =>
      summarySentences({ rows, importances, forInterview: [] });
    expect(read(["high", "low"])).toContain(
      "“Kubernetes” is not in the CV, but marked as less important.",
    );
    expect(read(["high", "high"])).toContain("“Kubernetes” is not in the CV.");
  });

  describe("why the band is not Everything", () => {
    // Preview pass, 2026-12-08: "MOST of what matters" above "strongly covers all 15 most important" read as a
    // contradiction; the sentence says that only less important requirements keep it down.
    const why = "Only requirements marked as less important keep the coverage from Everything.";

    it.each([
      ["a less important Partial", "partial", "medium"],
      ["a less important Missing", "missing", "low"],
    ] as const)(
      "says it after the first sentence when every High is Strong and %s is left",
      (_, match, importance) => {
        const sentences = summary([
          [row("A", "strong"), "high"],
          [row("B", match), importance],
        ]);
        expect(sentences[1]).toBe(why);
        expect(sentences).toHaveLength(3);
      },
    );

    it("says it for the one most important requirement too", () => {
      expect(
        summary([
          [row("A", "strong"), "high"],
          [row("B", "partial"), "low"],
        ])[1],
      ).toBe(why);
    });

    it.each([
      [
        "every requirement is Strong",
        [
          [row("A", "strong"), "high"],
          [row("B", "strong"), "low"],
        ],
      ],
      [
        "a High one is Partial",
        [
          [row("A", "partial"), "high"],
          [row("B", "missing"), "low"],
        ],
      ],
      [
        "a High one is Missing",
        [
          [row("A", "missing"), "high"],
          [row("B", "missing"), "low"],
        ],
      ],
      ["nothing is High", [[row("A", "missing"), "low"]]],
      [
        "only a Not counted one is short",
        [
          [row("A", "strong"), "high"],
          [row("B", "missing"), "not-counted"],
        ],
      ],
    ] as [string, [ResultRow, PageImportance][]][])("says nothing of it when %s", (_, pairs) => {
      expect(summary(pairs)).not.toContain(why);
    });
  });

  it("keeps the ADR's order of sentences", () => {
    expect(
      summary(
        [
          [row("Not counted", "missing"), "not-counted"],
          [row("Less missing", "missing"), "low"],
          [row("Less partial", "partial"), "medium"],
          [row("High missing", "missing"), "high"],
          [row("High partial", "partial"), "high"],
          [row("High strong", "strong"), "high"],
        ],
        [eu],
      ),
    ).toEqual([
      "The CV strongly covers 1 of the 3 most important requirements: “High strong”.",
      "It falls short on “High partial”.",
      "“High missing” is not in the CV.",
      "“Less partial” is only partly covered, but marked as less important.",
      "“Less missing” is not in the CV, but marked as less important.",
      "1 requirement is left out of the coverage.",
      "“Authorisation to work in the EU” is left for the interview, since a CV cannot show it.",
    ]);
  });

  describe("no result to judge", () => {
    it("says no requirements were found when there are none at all", () => {
      expect(summarySentences({ rows: [], importances: [], forInterview: [] })).toEqual([
        "No requirements were found in this description.",
      ]);
    });

    it("says nothing can be checked, then what is left for the interview, when no requirement is checkable", () => {
      expect(summarySentences({ rows: [], importances: [], forInterview: [eu] })).toEqual([
        "Nothing in this description can be checked against a CV.",
        "“Authorisation to work in the EU” is left for the interview, since a CV cannot show it.",
      ]);
    });
  });
});
