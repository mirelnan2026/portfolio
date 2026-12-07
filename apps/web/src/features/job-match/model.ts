import Anthropic from "@anthropic-ai/sdk";
import type { CheckedMatch, EvidenceList, SentRequirement } from "@mirelnan/ai";
import { fail, type Result } from "@mirelnan/domain";
import type { TokenUsage } from "../../server/model-pricing";
import {
  type ExtractedDescription,
  type ExtractFailure,
  extractRequest,
  readExtract,
} from "./extract";
import { type MatchFailure, matchRequest, readMatch } from "./match";

/**
 * Why a call gave no response to read: it ran out of time, the API refused or failed, or the visitor left and the
 * request was cancelled. Counted like the readers' failures (`failed:<step>:<reason>`).
 */
export type CallFailure = "timeout" | "api-error" | "aborted";

/** A call's outcome: its value or the name of why there is none, and the tokens it used either way. */
export type ModelOutcome<T, F extends string> = { usage: TokenUsage } & Result<T, F | CallFailure>;

/**
 * Job match's model, in the feature's own terms (ADR 0019): two calls, each returning a result already read and
 * checked, or a named failure, never an exception and never an API message. The handler depends only on this, so its
 * tests pass a fake that returns outcomes; the adapter below is the one place that knows the Anthropic API.
 */
export interface JobMatchModel {
  /** Reads a cleaned job description: its requirements, merged, and whether the list may be cut short. */
  extract(
    description: string,
    signal: AbortSignal,
  ): Promise<ModelOutcome<ExtractedDescription, ExtractFailure>>;
  /** Judges the checkable requirements against the CV's evidence; never sees the description. */
  match(
    sent: readonly SentRequirement[],
    evidence: EvidenceList,
    signal: AbortSignal,
  ): Promise<ModelOutcome<CheckedMatch[], MatchFailure>>;
}

/**
 * How long one call may take, and how often the SDK retries it (a rate limit or an overloaded API). Measured in the
 * evaluations (2026-12-06, 753 calls): 4.5 s at the 95th percentile, 11 s at most; 30 s leaves room for a long
 * description without holding a visitor for minutes. With one retry, both calls end within 2 × 2 × 30 s, under the
 * route's `maxDuration`.
 */
export const jobMatchCallSettings = {
  timeoutMs: 30_000,
  maxRetries: 1,
} as const;

const noUsage: TokenUsage = { inputTokens: 0, outputTokens: 0 };

export interface AnthropicJobMatchModelDeps {
  client: Anthropic;
  /** Error monitoring (ADR 0014): a timeout or an API failure, never a cancellation, never the visitor's text. */
  reportError: (error: unknown) => void;
}

/**
 * The adapter: sends the same request the evaluations send (`extractRequest`, `matchRequest`) and reads the response
 * with the same readers. A call that throws becomes a named failure with no tokens counted, since none came back.
 */
export function createAnthropicJobMatchModel(deps: AnthropicJobMatchModelDeps): JobMatchModel {
  async function call<T, F extends string>(
    request: Anthropic.MessageCreateParamsNonStreaming,
    read: (message: Anthropic.Message) => ModelOutcome<T, F>,
    signal: AbortSignal,
  ): Promise<ModelOutcome<T, F>> {
    try {
      const message = await deps.client.messages.create(request, {
        signal,
        timeout: jobMatchCallSettings.timeoutMs,
        maxRetries: jobMatchCallSettings.maxRetries,
      });
      return read(message);
    } catch (error) {
      // The visitor left: nothing went wrong, and nothing is reported.
      if (signal.aborted) return { usage: noUsage, ...fail("aborted") };
      deps.reportError(error);
      const failure =
        error instanceof Anthropic.APIConnectionTimeoutError ? "timeout" : "api-error";
      return { usage: noUsage, ...fail(failure) };
    }
  }

  return {
    extract: (description, signal) => call(extractRequest(description), readExtract, signal),
    match: (sent, evidence, signal) =>
      call(matchRequest(sent, evidence), (message) => readMatch(message, sent, evidence), signal),
  };
}
