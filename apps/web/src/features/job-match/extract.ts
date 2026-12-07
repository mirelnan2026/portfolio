import {
  buildExtractPrompt,
  type ExtractResult,
  extractResultSchema,
  extractUserMessage,
  jobMatchLimits,
  mergeRequirements,
} from "@mirelnan/ai";
import type Anthropic from "@anthropic-ai/sdk";
import type { Result } from "@mirelnan/domain";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { PricedModel, TokenUsage } from "../../server/model-pricing";
import { readStructured, type ResponseFailure } from "./structured-response";

/** Job match's model (ADR 0018): the cheapest that passes every case. A change goes through the evaluations. */
export const jobMatchModel: PricedModel = "claude-haiku-5-5";

/**
 * What every extract request asks of the model, shared with the evaluations so they measure what production sends.
 * Haiku 5.5 thinks by default and its thinking counts against max_tokens, on top of up to 40 requirements; the
 * evaluations record the real output, and the limit is sized from it. The effort is set, not left to the default:
 * a lower one is its own experiment (ADR 0018).
 */
export const extractRequestSettings = {
  max_tokens: 8_000,
  effort: "medium",
} as const;

/**
 * The extract request for one description: the fixed prompt, the description as text inside tags, and the result's
 * shape as a structured output. Production and the evaluations send the same object.
 */
export function extractRequest(
  description: string,
  model: PricedModel = jobMatchModel,
): Anthropic.MessageCreateParamsNonStreaming {
  return {
    model,
    max_tokens: extractRequestSettings.max_tokens,
    system: buildExtractPrompt(),
    messages: [{ role: "user", content: extractUserMessage(description) }],
    output_config: {
      effort: extractRequestSettings.effort,
      format: zodOutputFormat(extractResultSchema),
    },
  };
}

/** Why an extract response gave no usable result: the reader's reasons (`structured-response.ts`). */
export type ExtractFailure = ResponseFailure;

/**
 * What extract found: the schema's result, and whether the model listed as many requirements as it may. Given more,
 * it stops at the limit itself (2026-12-06), so a list at the limit may be cut short: the page then says that only
 * the first ones were analysed, and the counters count it (`atLimit`). Counted before repeats are merged, since the
 * model stopped at what it wrote.
 */
export type ExtractedDescription = ExtractResult & { atLimit: boolean };

export type ExtractOutcome = { usage: TokenUsage } & Result<ExtractedDescription, ExtractFailure>;

/**
 * Reads one extract response: a complete answer that passes the schema (`readStructured`), with repeated
 * requirements merged. A failure is never repaired: the visitor gets a generic error.
 */
export function readExtract(message: Anthropic.Message): ExtractOutcome {
  const read = readStructured(message, extractResultSchema);
  if (!read.ok) return read;
  return {
    usage: read.usage,
    ok: true,
    value: {
      isJobDescription: read.value.isJobDescription,
      // Text that is not a job description has no requirements, whatever the model listed with it.
      requirements: read.value.isJobDescription ? mergeRequirements(read.value.requirements) : [],
      atLimit:
        read.value.isJobDescription &&
        read.value.requirements.length === jobMatchLimits.maxRequirements,
    },
  };
}
