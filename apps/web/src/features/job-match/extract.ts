import {
  buildExtractPrompt,
  type ExtractResult,
  extractResultSchema,
  extractUserMessage,
  mergeRequirements,
} from "@mirelnan/ai";
import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { PricedModel, TokenUsage } from "../chat/pricing";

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
 * shape as a structured output. The same object is sent alone or inside a batch.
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

/** Why an extract response gave no usable result. Each is counted as `failed:<reason>`, never shown as it is. */
export type ExtractFailure =
  "max-tokens" | "refusal" | "stopped" | "no-text" | "invalid-json" | "schema";

export type ExtractOutcome = { usage: TokenUsage } & (
  { ok: true; result: ExtractResult } | { ok: false; failure: ExtractFailure }
);

/**
 * Reads one extract response, sent alone or in a batch: only a complete answer counts, its text must parse as JSON
 * and pass the schema with its limits (the API cannot enforce lengths or counts), and repeated requirements are
 * merged. A failure is never repaired: the visitor gets a generic error.
 */
export function readExtract(message: Anthropic.Message): ExtractOutcome {
  const usage = {
    inputTokens: message.usage.input_tokens,
    outputTokens: message.usage.output_tokens,
  };
  if (message.stop_reason === "max_tokens") return { usage, ok: false, failure: "max-tokens" };
  if (message.stop_reason === "refusal") return { usage, ok: false, failure: "refusal" };
  if (message.stop_reason !== "end_turn") return { usage, ok: false, failure: "stopped" };

  const text = message.content.flatMap((block) => (block.type === "text" ? [block.text] : []));
  if (text.length === 0) return { usage, ok: false, failure: "no-text" };

  let json: unknown;
  try {
    json = JSON.parse(text.join(""));
  } catch {
    return { usage, ok: false, failure: "invalid-json" };
  }
  const parsed = extractResultSchema.safeParse(json);
  if (!parsed.success) return { usage, ok: false, failure: "schema" };

  return {
    usage,
    ok: true,
    result: {
      isJobDescription: parsed.data.isJobDescription,
      // Text that is not a job description has no requirements, whatever the model listed with it.
      requirements: parsed.data.isJobDescription ? mergeRequirements(parsed.data.requirements) : [],
    },
  };
}
