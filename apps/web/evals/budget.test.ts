import { describe, expect, it } from "vitest";
import { BudgetGuard, costOf } from "./budget";

describe("costOf", () => {
  // The prices and their checks are tested with the table, in src/features/chat/pricing.test.ts.
  it("prices a response's usage as the API names it", () => {
    const cost = costOf("claude-haiku-5-5", { input_tokens: 1_000_000, output_tokens: 1_000_000 });
    expect(cost).toBeCloseTo(0.6, 6);
  });
});

describe("BudgetGuard", () => {
  it("is not exhausted below the limit", () => {
    const guard = new BudgetGuard(4);
    guard.add(3.9);
    expect(guard.exhausted).toBe(false);
  });

  it("is exhausted at the limit, so no further call is made", () => {
    const guard = new BudgetGuard(4);
    guard.add(4);
    expect(guard.exhausted).toBe(true);
  });

  it("refuses a negative amount, which would hide spending", () => {
    const guard = new BudgetGuard(4);
    expect(() => {
      guard.add(-1);
    }).toThrow();
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY])(
    "refuses a cost of %s: it would make the guard never stop",
    (usd) => {
      const guard = new BudgetGuard(4);
      expect(() => {
        guard.add(usd);
      }).toThrow();
      expect(guard.exhausted).toBe(false);
    },
  );

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])("refuses a limit of %s", (limit) => {
    expect(() => new BudgetGuard(limit)).toThrow();
  });

  it("adds a zero cost without changing the total", () => {
    const guard = new BudgetGuard(4);
    guard.add(0);
    expect(guard.total).toBe(0);
  });
});
