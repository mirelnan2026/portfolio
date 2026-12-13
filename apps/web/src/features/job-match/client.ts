import {
  jobMatchLimits,
  matchLevels,
  matchRules,
  requirementImportances,
  requirementKinds,
} from "@mirelnan/ai";
import { fail, ok, ownershipSchema, type Result } from "@mirelnan/domain";
import { z } from "zod";
import { homePageHref } from "@/lib/home-page-href";
import { type AnalysisStage, analysisStages, type JobMatchResponse } from "./contract";
import { type JobMatchPageFailure, pageFailureLines } from "./messages";

/** Why a request gave no analysis: a failure the visitor reads, or `aborted` when the visitor cancelled it. */
export type JobMatchClientFailure = JobMatchPageFailure | "aborted";

export type JobMatchReply = Result<JobMatchResponse, JobMatchClientFailure>;

/**
 * A link that is not a place on the home page becomes none: the evidence is still shown, as text, and the rest of
 * the result is kept (one bad link must not cost the visitor the analysis).
 */
const hrefSchema = z.string().regex(homePageHref).nullable().catch(null);

const evidenceSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  context: z.string().nullable(),
  ownership: ownershipSchema.nullable(),
  href: hrefSchema,
});

const requirementText = z.string().min(1).max(jobMatchLimits.maxRequirementLength);
const kind = z.enum(requirementKinds);
const importance = z.enum(requirementImportances);

const rowSchema = z.object({
  text: requirementText,
  kind,
  importance,
  minMonths: z.int().min(1).max(jobMatchLimits.maxMonthsAsked).nullable(),
  match: z.enum(matchLevels),
  years: z.object({ asked: z.int().min(1), shown: z.int().min(0).nullable() }).nullable(),
  similarTo: z.array(z.string().min(1).max(jobMatchLimits.maxRequirementLength)).max(10),
  evidence: z.array(evidenceSchema).max(jobMatchLimits.maxEvidencePerRequirement),
  checks: z.object({
    rules: z.array(z.enum(matchRules)).max(matchRules.length),
    unlisted: z.boolean(),
  }),
});

/**
 * The 200 response, as `contract.ts` describes it. Read with `z.object`, which drops fields it does not know: a field
 * the route adds later reaches nothing until the page reads it. Typed against the contract, so the two cannot drift.
 */
const responseSchema: z.ZodType<JobMatchResponse> = z.discriminatedUnion("outcome", [
  z.object({ outcome: z.literal("not-a-job-description") }),
  z.object({
    outcome: z.literal("matched"),
    atLimit: z.boolean(),
    rows: z.array(rowSchema).max(jobMatchLimits.maxRequirements),
    forInterview: z
      .array(z.object({ text: requirementText, kind, importance }))
      .max(jobMatchLimits.maxRequirements),
  }),
]);

/** Longer than any line the route sends: anything longer did not come from us. */
const maxErrorLength = 300;
const errorBodySchema = z.object({ error: z.string().min(1).max(maxErrorLength) });

/** The route's lines, back to their names. */
const failureByLine = new Map<string, JobMatchPageFailure>(
  Object.entries(pageFailureLines).map(([failure, line]) => [line, failure as JobMatchPageFailure]),
);

/**
 * What the page makes of a response: the analysis, or the failure named by the route's own line. A line the page
 * does not know (a guard's generic 403 or 503, a proxy's page) is `unavailable`, so the visitor never reads a
 * sentence the page did not write.
 */
export function readJobMatchReply(status: number, body: unknown): JobMatchReply {
  if (status === 200) {
    const parsed = responseSchema.safeParse(body);
    return parsed.success ? ok(parsed.data) : fail("unavailable");
  }
  const parsed = errorBodySchema.safeParse(body);
  const known = parsed.success ? failureByLine.get(parsed.data.error) : undefined;
  return fail(known ?? "unavailable");
}

/** One line of the stream, read loosely: a field it does not know is dropped, a line it does not know is skipped. */
const streamLineSchema = z.union([
  z.object({ stage: z.enum(analysisStages) }),
  z.object({ result: z.unknown() }),
  z.object({ error: z.unknown() }),
]);

/** Far longer than any analysis the route sends (40 rows of evidence): a stream past it did not come from us. */
export const maxStreamBytes = 1_000_000;

/**
 * Reads the route's stream: each stage as it begins goes to `onStage`, and the last line is the reply. A line that is
 * not JSON, a stream that ends before its last line or grows past `maxStreamBytes` is `unavailable`. A line of a kind
 * the page does not know yet is skipped, so the route can add one first.
 */
async function readStream(
  body: ReadableStream<Uint8Array>,
  onStage: (stage: AnalysisStage) => void,
): Promise<JobMatchReply> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffered = "";
  let received = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return fail("unavailable");
      received += value.byteLength;
      if (received > maxStreamBytes) return fail("unavailable");
      buffered += decoder.decode(value, { stream: true });
      let newline = buffered.indexOf("\n");
      while (newline !== -1) {
        const text = buffered.slice(0, newline).trim();
        buffered = buffered.slice(newline + 1);
        newline = buffered.indexOf("\n");
        if (text === "") continue;
        const line = streamLineSchema.safeParse(JSON.parse(text));
        if (!line.success) continue;
        if ("stage" in line.data) onStage(line.data.stage);
        else if ("result" in line.data) return readJobMatchReply(200, line.data.result);
        else return readJobMatchReply(500, line.data);
      }
    }
  } finally {
    // Nothing more is read: let the connection go (a no-op once the stream has ended).
    void reader.cancel().catch(() => undefined);
  }
}

export interface RequestJobMatchOptions {
  /** Told each stage as the route begins it. */
  onStage?: (stage: AnalysisStage) => void;
  fetchImpl?: typeof fetch;
}

/**
 * Asks for an analysis of the description as typed (the route cleans and measures it). Never throws: a network
 * error or a body it cannot read is `unavailable`, and a request the visitor cancelled through `signal`, while it was
 * sent or while its answer was read, is `aborted`. A refusal is plain JSON; an analysis that started is a stream.
 */
export async function requestJobMatch(
  description: string,
  signal: AbortSignal,
  { onStage = () => undefined, fetchImpl = fetch }: RequestJobMatchOptions = {},
): Promise<JobMatchReply> {
  try {
    const response = await fetchImpl("/api/job-match", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ description }),
      cache: "no-store",
      signal,
    });
    if (response.status !== 200) return readJobMatchReply(response.status, await response.json());
    if (response.body === null) return fail("unavailable");
    return await readStream(response.body, onStage);
  } catch {
    return fail(signal.aborted ? "aborted" : "unavailable");
  }
}
