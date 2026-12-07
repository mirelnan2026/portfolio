import { describe, expect, it } from "vitest";
import { formatElapsed } from "./format-elapsed";

describe("formatElapsed", () => {
  it.each([
    [0, "0.0s"],
    [99, "0.0s"],
    [1_200, "1.2s"],
    [12_345, "12.3s"],
    [61_000, "61.0s"],
  ])("shows %i ms as %s", (ms, label) => {
    expect(formatElapsed(ms)).toBe(label);
  });

  it("rounds down, so the count never shows a tenth that has not passed", () => {
    expect(formatElapsed(1_299)).toBe("1.2s");
  });

  it("shows a negative duration as zero, should the clock step back", () => {
    expect(formatElapsed(-50)).toBe("0.0s");
  });
});
