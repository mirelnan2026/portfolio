/**
 * The models the AI features and the evaluations may run on, with their prices in USD per million tokens, from the
 * pricing page. One table for all of them, so the evaluations and every feature's counters price a request the same
 * way. A model without a price is not a `PricedModel`, so choosing it for a feature fails the typecheck. Shared
 * infrastructure, not a feature's: it lives in `server/` so no feature imports another (ADR 0020).
 */
const pricePerMillion = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
} as const satisfies Record<string, { input: number; output: number }>;

export type PricedModel = keyof typeof pricePerMillion;

/** The tokens one or more requests used, as the API counts them (thinking is counted as output). */
export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

function isTokenCount(value: number): boolean {
  return Number.isInteger(value) && value >= 0;
}

/** What the tokens cost in USD. No prompt caching is used: its tokens would need their own prices. */
export function costUsd(model: PricedModel, usage: TokenUsage): number {
  if (!Object.hasOwn(pricePerMillion, model)) {
    throw new Error(`There is no price for the model ${model}`);
  }
  if (!isTokenCount(usage.inputTokens) || !isTokenCount(usage.outputTokens)) {
    throw new Error("Token counts must be non-negative whole numbers");
  }
  const price = pricePerMillion[model];
  return (usage.inputTokens * price.input + usage.outputTokens * price.output) / 1_000_000;
}

/**
 * The same cost in millionths of a dollar, rounded to a whole number: Redis adds whole numbers exactly (`HINCRBY`),
 * while adding decimals (`HINCRBYFLOAT`) drifts. Rounding moves a question's cost by at most half a millionth.
 */
export function costMicroUsd(model: PricedModel, usage: TokenUsage): number {
  return Math.round(costUsd(model, usage) * 1_000_000);
}
