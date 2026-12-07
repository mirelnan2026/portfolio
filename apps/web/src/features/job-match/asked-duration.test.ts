import { describe, expect, it } from "vitest";
import { askedDuration } from "./asked-duration";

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
