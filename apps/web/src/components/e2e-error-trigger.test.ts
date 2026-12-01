import { describe, expect, it } from "vitest";
import { asksToFail } from "./e2e-error-trigger";

describe("asksToFail", () => {
  it.each([
    ["?e2e-error=page", "page", true],
    ["?e2e-error=global", "global", true],
    ["?skill=php&e2e-error=page", "page", true],
    ["?e2e-error=page", "global", false],
    ["?e2e-error=global", "page", false],
    ["?e2e-error=", "page", false],
    ["?e2e-error=PAGE", "page", false],
    ["?skill=php", "page", false],
    ["", "global", false],
  ] as const)("%j asks the %s boundary to fail: %s", (search, boundary, expected) => {
    expect(asksToFail(search, boundary)).toBe(expected);
  });
});
