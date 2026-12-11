import { describe, expect, it } from "vitest";
import { askedDuration, askedToShow } from "./asked-duration";

describe("askedDuration", () => {
  it.each([
    [12, "1 year"],
    [36, "3 years"],
    [60, "5 years"],
    [600, "50 years"],
    [6, "6 months"],
    [1, "1 month"],
    [18, "18 months"],
    [30, "30 months"],
  ])("says %i months as %s, never rounded", (months, said) => {
    expect(askedDuration(months)).toBe(said);
  });
});

describe("askedToShow", () => {
  const years = { asked: 72, shown: 124 };

  it.each([
    ["Partial", "partial"],
    ["Missing", "missing"],
  ] as const)(
    "shows the months asked on a %s row, where they explain the shortfall",
    (_name, match) => {
      expect(askedToShow({ match, years })).toBe(72);
    },
  );

  it("shows none on a Strong row: every year asked is met", () => {
    expect(askedToShow({ match: "strong", years })).toBeNull();
  });

  it("shows none on a row that asks for no duration", () => {
    expect(askedToShow({ match: "partial", years: null })).toBeNull();
  });
});
