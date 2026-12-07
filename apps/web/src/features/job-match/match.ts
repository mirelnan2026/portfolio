import {
  buildMatchPrompt,
  type CheckedMatch,
  checkMatch,
  type EvidenceList,
  type MatchCheckFailure,
  matchResultSchema,
  matchUserMessage,
  type SentRequirement,
} from "@mirelnan/ai";
import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { PricedModel, TokenUsage } from "../chat/pricing";
import { jobMatchModel } from "./extract";
import { readStructured, type ResponseFailure } from "./structured-response";

/**
 * What every match request asks of the model, shared with the evaluations so they measure what production sends.
 * The answer is short (a level and a few ids per requirement, no text), but Haiku 5.5 thinks by default and its
 * thinking counts against max_tokens; the evaluations record the real output, and the limit is sized from it.
 */
export const matchRequestSettings = {
  max_tokens: 8_000,
  effort: "medium",
} as const;

/** The efforts the match call is measured at: production's, and the one above it (an experiment, ADR 0018). */
export const matchEfforts = ["medium", "high"] as const;
export type MatchEffort = (typeof matchEfforts)[number];

/**
 * The match request: the fixed prompt, then the CV's evidence and the checkable requirements as text inside tags,
 * and the result's shape as a structured output. Never the job description: only what extract listed from it.
 */
export function matchRequest(
  requirements: readonly SentRequirement[],
  evidence: EvidenceList,
  model: PricedModel = jobMatchModel,
  effort: MatchEffort = matchRequestSettings.effort,
): Anthropic.MessageCreateParamsNonStreaming {
  return {
    model,
    max_tokens: matchRequestSettings.max_tokens,
    system: buildMatchPrompt(),
    messages: [{ role: "user", content: matchUserMessage(requirements, evidence.items) }],
    output_config: {
      effort,
      format: zodOutputFormat(matchResultSchema),
    },
  };
}

/**
 * Why a match response gave no usable result: the reader's reasons, or the check's against what was sent (a
 * requirement answered twice or not at all, an unknown evidence id, a level without its evidence). Each is counted
 * as `failed:<reason>`.
 */
export type MatchFailure = ResponseFailure | MatchCheckFailure;

export type MatchOutcome = { usage: TokenUsage } & (
  { ok: true; matches: CheckedMatch[] } | { ok: false; failure: MatchFailure }
);

/**
 * Reads one match response: a complete answer that passes the schema, then `checkMatch` against the requirements and
 * the evidence that were sent, which rejects a wrong answer whole and applies the years check. A failure is never
 * repaired: the visitor gets a generic error.
 */
export function readMatch(
  message: Anthropic.Message,
  requirements: readonly SentRequirement[],
  evidence: EvidenceList,
): MatchOutcome {
  const read = readStructured(message, matchResultSchema);
  if (!read.ok) return read;
  const checked = checkMatch(requirements, evidence, read.data);
  if (!checked.ok) return { usage: read.usage, ok: false, failure: checked.failure };
  return { usage: read.usage, ok: true, matches: checked.matches };
}
