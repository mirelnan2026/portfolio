import type { MatchLevel } from "@mirelnan/ai";
import { describe, expect, it } from "vitest";
import type { InterviewItem, ResultRow } from "./contract";
import type { PageImportance } from "./coverage";
import { maxNameLength, shortName, summaryOf } from "./summary";

function row(text: string, match: MatchLevel): ResultRow {
  return {
    text,
    kind: "technology",
    importance: "required",
    minMonths: null,
    match,
    years: null,
    similarTo: [],
    checks: { rules: [], unlisted: false },
    evidence: [],
  };
}

const interview = (text: string): InterviewItem => ({
  text,
  kind: "other",
  importance: "required",
});

/** The summary for rows given as `[row, importance]`, with nothing left for the interview unless given. */
function summary(pairs: [ResultRow, PageImportance][], forInterview: InterviewItem[] = []) {
  return summaryOf({
    rows: pairs.map(([item]) => item),
    importances: pairs.map(([, importance]) => importance),
    forInterview,
  });
}

describe("summaryOf", () => {
  it("writes the mock's example, one line per match, then the interview", () => {
    expect(
      summary(
        [
          [row("Building and maintaining a design system", "strong"), "high"],
          [row("5+ years of TypeScript", "strong"), "high"],
          [row("CI/CD", "strong"), "high"],
          [row("5+ years of React", "partial"), "high"],
          [row("Kubernetes", "missing"), "low"],
        ],
        [interview("Authorisation to work in the EU")],
      ),
    ).toEqual({
      kind: "lines",
      lines: [
        {
          kind: "strong",
          count: 3,
          names: ["Building and maintaining a design system", "5+ years of TypeScript", "CI/CD"],
          more: 0,
        },
        { kind: "partial", count: 1, names: ["5+ years of React"], more: 0 },
        { kind: "missing", count: 1, names: ["Kubernetes"], more: 0 },
        { kind: "interview", count: 1, names: ["Authorisation to work in the EU"], more: 0 },
      ],
    });
  });

  it("names at most 3 on a line and counts the rest", () => {
    const result = summary(["A", "B", "C", "D", "E"].map((text) => [row(text, "missing"), "high"]));
    expect(result).toEqual({
      kind: "lines",
      lines: [{ kind: "missing", count: 5, names: ["A", "B", "C"], more: 2 }],
    });
  });

  it("names the most important first, then the description's order", () => {
    const result = summary([
      [row("Low one", "strong"), "low"],
      [row("Medium one", "strong"), "medium"],
      [row("First high", "strong"), "high"],
      [row("Second high", "strong"), "high"],
    ]);
    expect(result.kind === "lines" && result.lines[0]?.names).toEqual([
      "First high",
      "Second high",
      "Medium one",
    ]);
  });

  it("leaves out a line with nothing in it", () => {
    const result = summary([[row("A", "strong"), "high"]]);
    expect(result.kind === "lines" && result.lines.map(({ kind }) => kind)).toEqual(["strong"]);
  });

  it("lists only counted requirements: a Not counted one is in the table only", () => {
    const result = summary([
      [row("Counted", "missing"), "high"],
      [row("Left out", "missing"), "not-counted"],
    ]);
    expect(result).toEqual({
      kind: "lines",
      lines: [{ kind: "missing", count: 1, names: ["Counted"], more: 0 }],
    });
  });

  it("counts a row with no importance as Not counted", () => {
    expect(
      summaryOf({
        rows: [row("A", "strong"), row("B", "missing")],
        importances: ["high"],
        forInterview: [],
      }),
    ).toEqual({ kind: "lines", lines: [{ kind: "strong", count: 1, names: ["A"], more: 0 }] });
  });

  it("follows the importance: the same rows list something else when it changes", () => {
    const rows = [row("React", "strong"), row("Kubernetes", "missing")];
    expect(summaryOf({ rows, importances: ["high", "high"], forInterview: [] })).toMatchObject({
      lines: [{ kind: "strong" }, { kind: "missing" }],
    });
    expect(
      summaryOf({ rows, importances: ["high", "not-counted"], forInterview: [] }),
    ).toMatchObject({ lines: [{ kind: "strong" }] });
  });

  it("asks for an importance when none is counted and nothing is left for the interview", () => {
    expect(summary([[row("A", "strong"), "not-counted"]])).toEqual({
      kind: "sentence",
      text: "Give at least one requirement an importance.",
    });
  });

  it("lists only the interview when no requirement is checkable", () => {
    expect(summary([], [interview("Excellent communication")])).toEqual({
      kind: "lines",
      lines: [{ kind: "interview", count: 1, names: ["Excellent communication"], more: 0 }],
    });
  });

  it("says no requirements were found when there are none at all", () => {
    expect(summary([])).toEqual({
      kind: "sentence",
      text: "No requirements were found in this description.",
    });
  });
});

describe("shortName", () => {
  it("keeps a name at the limit whole", () => {
    const name = "x".repeat(maxNameLength);
    expect(shortName(name)).toBe(name);
  });

  it("cuts a longer one at a word, without the punctuation before the cut", () => {
    expect(
      shortName("Modern CSS architecture (CSS-in-JS, Tailwind, styled-components, etc.)"),
    ).toBe("Modern CSS architecture (CSS-in-JS…");
    expect(shortName("API integration with .NET backend services")).toBe(
      "API integration with .NET backend…",
    );
  });

  it("cuts inside a first word longer than the limit", () => {
    expect(shortName("y".repeat(maxNameLength + 5))).toBe(`${"y".repeat(maxNameLength)}…`);
  });

  it("trims spaces around the name first", () => {
    expect(shortName("  React  ")).toBe("React");
  });
});
