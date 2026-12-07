import {
  type BuiltEvidence,
  type CheckedMatch,
  type ExtractedRequirement,
  type MatchLevel,
  type RequirementImportance,
  type RequirementKind,
  withRequirementIds,
  type YearsCheck,
} from "@mirelnan/ai";
import { fail, ok, type Result, toYearMonth, type YearMonth } from "@mirelnan/domain";
import { withinTime } from "../../server/within-time";
import { costMicroUsd, type TokenUsage } from "../../server/model-pricing";
import { jobMatchModel, type ExtractFailure } from "./extract";
import { type ShownEvidence, shownEvidence } from "./evidence-links";
import type { MatchFailure } from "./match";
import { jobMatchMessages } from "./messages";
import type { CallFailure, JobMatchModel } from "./model";
import { parseJobMatchRequest, type RequestFailure } from "./request";

/**
 * Why an analysis gave no result, as `<step>:<reason>` (owner decision, 2026-12-07): the step says which call needs
 * attention (a cut-off answer in extract and in match are fixed in different places), the reason why. Counted as
 * `failed:<step>:<reason>`. `aborted` is a visitor who left between two steps: counted as abandoned, never failed.
 */
export type AnalysisFailure =
  | `request:${RequestFailure}`
  | `extract:${ExtractFailure | CallFailure}`
  | "evidence:unavailable"
  | `match:${MatchFailure | CallFailure}`
  | "aborted";

/** A visitor who left: between two steps, or while a call was in flight. */
type Abandonment = Extract<AnalysisFailure, "aborted" | `${string}:aborted`>;

/** The failures the counters record: every one but a visitor who left. */
export type CountedFailure = Exclude<AnalysisFailure, Abandonment>;

function isAbandonment(failure: AnalysisFailure): failure is Abandonment {
  return failure === "aborted" || failure.endsWith(":aborted");
}

/** A checkable requirement as the page shows it: what extract found, the checked match and its evidence. */
export interface ResultRow {
  text: string;
  kind: RequirementKind;
  importance: RequirementImportance;
  minMonths: number | null;
  match: MatchLevel;
  years: YearsCheck | null;
  evidence: ShownEvidence[];
}

/** A requirement a CV cannot show: never judged, left for the interview. */
export interface InterviewItem {
  text: string;
  kind: RequirementKind;
  importance: RequirementImportance;
}

/**
 * The response to an analysis that ran (200). Rows are in the description's order; the page groups them. Only
 * labels and links built from the data: no text the model wrote about the owner.
 */
export type JobMatchResponse =
  | { outcome: "not-a-job-description" }
  | { outcome: "matched"; atLimit: boolean; rows: ResultRow[]; forInterview: InterviewItem[] };

/** What one analysis used and cost: every response that came back, failed ones included. */
export interface AnalysisCost extends TokenUsage {
  /** Millionths of a dollar, a whole number (`costMicroUsd`). */
  costMicroUsd: number;
}

/** One requirement as the counters see it: values from fixed lists and evidence ids, never its text. */
export interface CountedRequirement {
  kind: RequirementKind;
  importance: RequirementImportance;
  checkable: boolean;
  /** Null for a requirement that is not checkable: it was never judged. */
  match: MatchLevel | null;
  evidenceIds: readonly string[];
}

/**
 * One analysis for the counters (ADR 0018). A visitor who left is counted only as abandoned, with its cost. No
 * description, no requirement text, no IP.
 */
export type AnalysisStats = AnalysisCost &
  (
    | { outcome: "abandoned" }
    | { outcome: "failed"; failure: CountedFailure; inputChars: number; durationMs: number }
    | { outcome: "not-a-job-description"; inputChars: number; durationMs: number }
    | {
        outcome: "matched";
        inputChars: number;
        durationMs: number;
        atLimit: boolean;
        requirements: CountedRequirement[];
      }
  );

export interface JobMatchHandlerDeps {
  model: JobMatchModel;
  /** The CV's evidence for the month given (`loadEvidence` over the repositories), read only when a match runs. */
  loadEvidence: (month: YearMonth) => Promise<BuiltEvidence>;
  now: () => Date;
  /** Error monitoring (ADR 0014): what failed, never the description. */
  reportError: (error: unknown) => void;
  /** Counts the analysis; it must not throw or wait (the route counts in the background). */
  record: (stats: AnalysisStats) => void;
}

/** The database has no query timeout: a read slower than this fails the analysis rather than hold it. */
export const evidenceTimeoutMs = 5_000;

const noStore = { "Cache-Control": "no-store" };

/** What a successful pipeline found, before it is shaped for the page and the counters. */
type Analysis =
  | { outcome: "not-a-job-description" }
  | {
      outcome: "matched";
      atLimit: boolean;
      judged: {
        requirement: ExtractedRequirement;
        checked: CheckedMatch;
        evidence: ShownEvidence[];
      }[];
      forInterview: ExtractedRequirement[];
    };

/** What the pipeline used along the way, kept whatever step it stopped at. */
interface Tally {
  usage: TokenUsage;
  inputChars: number;
}

/**
 * The pipeline (ADR 0019): each step returns a result, and the first failure leaves with its name. Read the request,
 * extract, stop for text that is not a job description, keep the checkable requirements, load the evidence, match.
 * Nothing is repaired, and no step throws for an expected outcome.
 */
async function analyse(
  request: Request,
  deps: JobMatchHandlerDeps,
  tally: Tally,
): Promise<Result<Analysis, AnalysisFailure>> {
  const { signal } = request;
  // A function, not the property: TypeScript would keep `signal.aborted` false after the first check, but the
  // visitor can leave during any await.
  const visitorLeft = () => signal.aborted;
  const add = (usage: TokenUsage) => {
    tally.usage.inputTokens += usage.inputTokens;
    tally.usage.outputTokens += usage.outputTokens;
  };

  const parsed = await parseJobMatchRequest(request);
  if (!parsed.ok) return fail(`request:${parsed.failure}`);
  const { description } = parsed.value;
  tally.inputChars = description.length;

  const extracted = await deps.model.extract(description, signal);
  add(extracted.usage);
  if (!extracted.ok) return fail(`extract:${extracted.failure}`);
  const { isJobDescription, requirements, atLimit } = extracted.value;
  if (!isJobDescription) return ok({ outcome: "not-a-job-description" });

  const checkable = requirements.filter((requirement) => requirement.checkable);
  const forInterview = requirements.filter((requirement) => !requirement.checkable);
  // Nothing a CV can show: no evidence to read, no second call to pay for.
  if (checkable.length === 0) return ok({ outcome: "matched", atLimit, judged: [], forInterview });
  if (visitorLeft()) return fail("aborted");

  let evidence: BuiltEvidence;
  try {
    evidence = await withinTime(
      () => deps.loadEvidence(toYearMonth(deps.now())),
      evidenceTimeoutMs,
      "Loading the job match evidence",
    );
  } catch (error) {
    deps.reportError(error);
    return fail("evidence:unavailable");
  }
  if (visitorLeft()) return fail("aborted");

  const sent = withRequirementIds(checkable);
  const matched = await deps.model.match(sent, evidence, signal);
  add(matched.usage);
  if (!matched.ok) return fail(`match:${matched.failure}`);

  // The check answered every requirement sent exactly once, so each finds its match.
  const checkedOf = new Map(matched.value.map((checked) => [checked.requirementId, checked]));
  const judged = sent.flatMap(({ id, requirement }) => {
    const checked = checkedOf.get(id);
    return checked === undefined
      ? []
      : [{ requirement, checked, evidence: shownEvidence(checked.evidenceIds, evidence.views) }];
  });
  return ok({ outcome: "matched", atLimit, judged, forInterview });
}

/** The page's response: rows in the description's order, and what is left for the interview. */
function responseOf(analysis: Analysis): JobMatchResponse {
  if (analysis.outcome === "not-a-job-description") return analysis;
  return {
    outcome: "matched",
    atLimit: analysis.atLimit,
    rows: analysis.judged.map(({ requirement, checked, evidence }) => ({
      text: requirement.text,
      kind: requirement.kind,
      importance: requirement.importance,
      minMonths: requirement.minMonths,
      match: checked.match,
      years: checked.years,
      evidence,
    })),
    forInterview: analysis.forInterview.map(({ text, kind, importance }) => ({
      text,
      kind,
      importance,
    })),
  };
}

/** The counters' view of the requirements: kinds, labels and matches, never their text. */
function countedOf(analysis: Analysis & { outcome: "matched" }): CountedRequirement[] {
  return [
    ...analysis.judged.map(({ requirement, checked }) => ({
      kind: requirement.kind,
      importance: requirement.importance,
      checkable: true,
      match: checked.match,
      evidenceIds: checked.evidenceIds,
    })),
    ...analysis.forInterview.map(({ kind, importance }) => ({
      kind,
      importance,
      checkable: false,
      match: null,
      evidenceIds: [],
    })),
  ];
}

/** A refused request is the visitor's to fix (413, 400); anything after it is ours (502). One line each, generic. */
function failureResponse(failure: AnalysisFailure): Response {
  const status = failure === "request:too-large" ? 413 : failure.startsWith("request:") ? 400 : 502;
  const error = status === 502 ? jobMatchMessages.unavailable : jobMatchMessages.invalid;
  return Response.json({ error }, { status, headers: noStore });
}

/**
 * The analysis as the counters see it. A visitor who left is abandoned whatever step noticed it, even when the
 * result was ready: nobody read it.
 */
function statsOf(
  result: Result<Analysis, AnalysisFailure>,
  visitorLeft: boolean,
  inputChars: number,
  durationMs: number,
  cost: AnalysisCost,
): AnalysisStats {
  const abandoned: AnalysisStats = { outcome: "abandoned", ...cost };
  if (visitorLeft) return abandoned;
  if (!result.ok) {
    const { failure } = result;
    if (isAbandonment(failure)) return abandoned;
    return { outcome: "failed", failure, inputChars, durationMs, ...cost };
  }
  if (result.value.outcome === "not-a-job-description") {
    return { outcome: "not-a-job-description", inputChars, durationMs, ...cost };
  }
  return {
    outcome: "matched",
    inputChars,
    durationMs,
    atLimit: result.value.atLimit,
    requirements: countedOf(result.value),
    ...cost,
  };
}

/** One job match analysis over HTTP: the pipeline, then the counters and one log line, then the response. */
export async function handleJobMatchRequest(
  request: Request,
  deps: JobMatchHandlerDeps,
): Promise<Response> {
  const started = deps.now();
  const tally: Tally = { usage: { inputTokens: 0, outputTokens: 0 }, inputChars: 0 };
  const result = await analyse(request, deps, tally);
  const durationMs = deps.now().getTime() - started.getTime();
  const cost: AnalysisCost = {
    ...tally.usage,
    costMicroUsd: costMicroUsd(jobMatchModel, tally.usage),
  };

  const stats = statsOf(result, request.signal.aborted, tally.inputChars, durationMs, cost);
  deps.record(stats);

  // The one info line per analysis the server keeps: outcome, failure, counts, time and cost, never the description,
  // a requirement or the IP.
  // eslint-disable-next-line no-console -- the one info line per analysis (as the chat's chat_turn)
  console.info(
    JSON.stringify({
      event: "job_match",
      outcome: stats.outcome,
      failure: stats.outcome === "failed" ? stats.failure : null,
      requirements: stats.outcome === "matched" ? stats.requirements.length : 0,
      atLimit: stats.outcome === "matched" ? stats.atLimit : false,
      durationMs,
      ...cost,
    }),
  );

  if (!result.ok) return failureResponse(result.failure);
  return Response.json(responseOf(result.value), { headers: noStore });
}
