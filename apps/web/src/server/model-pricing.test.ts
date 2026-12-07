import { describe, expect, it } from "vitest";
import { costMicroUsd, costUsd, type PricedModel } from "./model-pricing";

const million = { inputTokens: 1_000_000, outputTokens: 1_000_000 };

describe("costUsd", () => {
  it("prices Haiku 5.5 at $0.10 input and $0.50 output per million tokens", () => {
    expect(costUsd("claude-haiku-5-5", million)).toBeCloseTo(0.6, 6);
  });

  it("prices Sonnet 5.5 at $2 input and $10 output per million tokens", () => {
    expect(costUsd("claude-sonnet-5-5", million)).toBeCloseTo(12, 6);
  });

  it("prices input and output tokens separately", () => {
    expect(costUsd("claude-haiku-5-5", { inputTokens: 1_000_000, outputTokens: 0 })).toBeCloseTo(
      0.1,
      6,
    );
    expect(costUsd("claude-haiku-5-5", { inputTokens: 0, outputTokens: 1_000_000 })).toBeCloseTo(
      0.5,
      6,
    );
  });

  it("costs nothing for no tokens", () => {
    expect(costUsd("claude-sonnet-5-5", { inputTokens: 0, outputTokens: 0 })).toBe(0);
  });

  it.each([
    ["negative input tokens", { inputTokens: -1, outputTokens: 0 }],
    ["fractional output tokens", { inputTokens: 0, outputTokens: 1.5 }],
    ["NaN input tokens", { inputTokens: Number.NaN, outputTokens: 0 }],
  ])("refuses %s, which would give a wrong cost", (_case, usage) => {
    expect(() => costUsd("claude-haiku-5-5", usage)).toThrow();
  });

  it("refuses a model it has no price for, with a clear message", () => {
    expect(() => costUsd("claude-unknown" as PricedModel, million)).toThrow(/no price/i);
  });

  it("gives every model in the table a price above zero", () => {
    for (const model of ["claude-haiku-5-5", "claude-sonnet-5-5"] as const) {
      expect(costUsd(model, million)).toBeGreaterThan(0);
    }
  });
});

describe("costMicroUsd", () => {
  it("gives the cost in millionths of a dollar, as a whole number", () => {
    // A typical answer: 4 000 tokens read, 300 written, on Haiku 5.5: $0.00055.
    expect(costMicroUsd("claude-haiku-5-5", { inputTokens: 4_000, outputTokens: 300 })).toBe(550);
  });

  it("rounds a fraction of a millionth to the nearest whole one", () => {
    // 7 input tokens on Haiku 5.5 cost 0.7 millionths.
    expect(costMicroUsd("claude-haiku-5-5", { inputTokens: 7, outputTokens: 0 })).toBe(1);
    expect(costMicroUsd("claude-haiku-5-5", { inputTokens: 3, outputTokens: 0 })).toBe(0);
  });
});
