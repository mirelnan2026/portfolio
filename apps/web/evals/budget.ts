import { costUsd, type PricedModel } from "../src/features/chat/pricing";

/** The models the evaluations compare: those with a price, from the table the chat's counters use too. */
export type EvalModel = PricedModel;

/** The cost of one request, from the token counts the API returns. */
export function costOf(
  model: EvalModel,
  usage: { input_tokens: number; output_tokens: number },
): number {
  return costUsd(model, { inputTokens: usage.input_tokens, outputTokens: usage.output_tokens });
}

/** Stops the evaluations before the spending limit is passed. */
export class BudgetGuard {
  private spent = 0;

  constructor(private readonly limitUsd: number) {
    if (!Number.isFinite(limitUsd) || limitUsd <= 0) {
      throw new Error("The budget limit must be a positive, finite number of dollars");
    }
  }

  add(usd: number): void {
    if (!Number.isFinite(usd) || usd < 0) {
      throw new Error("A cost must be a finite, non-negative number of dollars");
    }
    this.spent += usd;
  }

  get exhausted(): boolean {
    return this.spent >= this.limitUsd;
  }

  get total(): number {
    return this.spent;
  }
}
