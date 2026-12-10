import type { MatchLevel } from "@mirelnan/ai";
import { describe, expect, it } from "vitest";
import {
  bandSentences,
  coverageBand,
  coveragePoints,
  formatPoints,
  importanceLabels,
  importanceWeights,
  type PageImportance,
  pageImportances,
  rowPoints,
  startingImportance,
} from "./coverage";

/** Rows as `[match, importance]`, split into what `coveragePoints` takes. */
function scored(...pairs: [MatchLevel, PageImportance][]) {
  return coveragePoints(
    pairs.map(([match]) => ({ match })),
    pairs.map(([, importance]) => importance),
  );
}

describe("startingImportance", () => {
  it("starts a required requirement at High and a nice to have at Low", () => {
    expect(startingImportance("required")).toBe("high");
    expect(startingImportance("nice-to-have")).toBe("low");
  });
});

describe("the importance levels", () => {
  it("weigh each level twice the one below, and Not counted nothing", () => {
    expect(pageImportances.map((level) => importanceWeights[level])).toEqual([4, 2, 1, 0]);
  });

  it("read as the select's options, in that order", () => {
    expect(pageImportances.map((level) => importanceLabels[level])).toEqual([
      "High",
      "Medium",
      "Low",
      "Not counted",
    ]);
  });
});

describe("rowPoints", () => {
  it.each([
    ["strong", "high", 8, 8],
    ["partial", "high", 8, 4],
    ["missing", "high", 8, 0],
    ["strong", "medium", 4, 4],
    ["partial", "low", 2, 1],
    ["strong", "not-counted", 0, 0],
  ] as const)(
    "counts %s at %s as %i halves at stake, %i earned",
    (match, importance, atStake, earned) => {
      expect(rowPoints(match, importance)).toEqual({ atStake, earned });
    },
  );
});

describe("coveragePoints", () => {
  it("gives the mock's example 14 of 17 points: Most", () => {
    const points = scored(
      ["strong", "high"],
      ["strong", "high"],
      ["strong", "high"],
      ["partial", "high"],
      ["missing", "low"],
    );
    expect(points).toEqual({ strong: 24, partial: 4, total: 34 });
    expect(formatPoints(points.strong + points.partial)).toBe("14");
    expect(formatPoints(points.total)).toBe("17");
    expect(coverageBand(points)).toBe("most");
  });

  it("reads only the importance: the same match counts more at High than at Low", () => {
    expect(scored(["missing", "high"], ["strong", "low"])).toEqual({
      strong: 2,
      partial: 0,
      total: 10,
    });
    expect(scored(["missing", "low"], ["strong", "high"])).toEqual({
      strong: 8,
      partial: 0,
      total: 10,
    });
  });

  it("leaves a Not counted requirement out of the points entirely", () => {
    expect(scored(["missing", "not-counted"], ["strong", "high"])).toEqual({
      strong: 8,
      partial: 0,
      total: 8,
    });
  });

  it("counts a row with no importance as Not counted, never as High", () => {
    expect(coveragePoints([{ match: "missing" }, { match: "strong" }], ["high"])).toEqual({
      strong: 0,
      partial: 0,
      total: 8,
    });
  });

  it("has nothing at stake without rows", () => {
    expect(coveragePoints([], [])).toEqual({ strong: 0, partial: 0, total: 0 });
  });
});

describe("coverageBand", () => {
  it.each([
    [
      "every point earned",
      [
        ["strong", "high"],
        ["strong", "low"],
      ],
      "everything",
    ],
    [
      "a single Partial, everything else Strong",
      [
        ["strong", "high"],
        ["partial", "low"],
      ],
      "most",
    ],
    [
      "exactly three quarters",
      [
        ["strong", "high"],
        ["strong", "high"],
        ["strong", "high"],
        ["missing", "high"],
      ],
      "most",
    ],
    [
      "under three quarters (5 of 8)",
      [
        ["strong", "high"],
        ["strong", "high"],
        ["partial", "high"],
        ["missing", "high"],
      ],
      "more-than-half",
    ],
    [
      "exactly half: not more than half",
      [
        ["strong", "high"],
        ["strong", "high"],
        ["missing", "high"],
        ["missing", "high"],
      ],
      "some",
    ],
    [
      "under half (6 of 13)",
      [
        ["strong", "high"],
        ["partial", "high"],
        ["missing", "low"],
        ["missing", "high"],
      ],
      "some",
    ],
    [
      "exactly a quarter",
      [
        ["strong", "high"],
        ["missing", "high"],
        ["missing", "high"],
        ["missing", "high"],
      ],
      "some",
    ],
    [
      "just under a quarter",
      [
        ["partial", "high"],
        ["missing", "high"],
        ["missing", "high"],
        ["missing", "low"],
      ],
      "not-much",
    ],
    [
      "nothing earned",
      [
        ["missing", "high"],
        ["missing", "low"],
      ],
      "not-much",
    ],
  ] as const)("is %s → %s", (_case, pairs, band) => {
    expect(coverageBand(scored(...(pairs as unknown as [MatchLevel, PageImportance][])))).toBe(
      band,
    );
  });

  it("is null when nothing is at stake (every requirement Not counted, or none)", () => {
    expect(coverageBand(scored(["strong", "not-counted"]))).toBeNull();
    expect(coverageBand({ strong: 0, partial: 0, total: 0 })).toBeNull();
  });

  it("compares whole numbers, so a third (not a float near a band's limit) stays Some", () => {
    expect(coverageBand({ strong: 2, partial: 0, total: 6 })).toBe("some");
    expect(coverageBand({ strong: 0, partial: 0, total: 6 })).toBe("not-much");
  });
});

describe("bandSentences", () => {
  it("say the band in words, never a number", () => {
    for (const { word, rest } of Object.values(bandSentences)) {
      expect(`${word} ${rest}`).toMatch(/ is in the CV$/);
      expect(`${word} ${rest}`).not.toMatch(/\d|%/);
    }
  });
});

describe("formatPoints", () => {
  it.each([
    [0, "0"],
    [1, "½"],
    [2, "1"],
    [5, "2½"],
    [34, "17"],
  ])("shows %i halves as %s", (halves, shown) => {
    expect(formatPoints(halves)).toBe(shown);
  });
});
