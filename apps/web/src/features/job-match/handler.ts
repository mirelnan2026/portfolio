import {
  type BuiltEvidence,
  type CheckedMatch,
  type ExtractedRequirement,
  withRequirementIds,
} from "@mirelnan/ai";
import { fail, ok, type Result, toYearMonth, type YearMonth } from "@mirelnan/domain";
import { costMicroUsd, type TokenUsage } from "@/server/model-pricing";
import { withinTime } from "@/server/within-time";
import {
  type Abandonment,
  type AnalysisCost,
  type AnalysisFailure,
  type AnalysisStage,
  type AnalysisStats,
  type AnalysisTiming,
  type CountedRequirement,
  type JobMatchError,
  type JobMatchResponse,
  type JobMatchStreamLine,
  type ShownEvidence,
  streamContentType,
} from "./contract";
import { shownEvidence } from "./evidence-links";
import { jobMatchModel } from "./extract";
import { jobMatchMessages } from "./messages";
import type { JobMatchModel } from "./model";
import { parseJobMatchRequest, type RequestFailure } from "./request";

/** A visitor who left, whatever step noticed it: counted as abandoned, never as failed. */
function isAbandonment(failure: AnalysisFailure): failure is Abandonment {
  return failure === "aborted" || failure.endsWith(":aborted");
}

export interface JobMatchHandlerDeps {
  model: JobMatchModel;
  /**
   * The CV's evidence for the month given (`loadEvidence` over the repositories). Read alongside extract, once the
   * request passed every check; used only when a match runs.
   */
  loadEvidence: (month: YearMonth) => Promise<BuiltEvidence>;
  now: () => Date;
  /** Error monitoring (ADR 0014): what failed, never the description. */
  reportError: (error: unknown) => void;
  /** Counts the analysis; it must not throw or wait (the route counts in the background). */
  record: (stats: AnalysisStats) => void;
}

/**
 * The database has no query timeout: a read slower than this, counted from when it starts (alongside extract), fails
 * the analysis rather than hold it. Long enough for the first read after Neon has suspended its compute and the
 * function has gone cold (5 s was not, 2026-12-11).
 */
export const evidenceTimeoutMs = 10_000;

/** The evidence read's outcome. It never rejects: the error is kept for the report, made only if a match needed it. */
type EvidenceRead = { ok: true; value: BuiltEvidence } | { ok: false; error: unknown };

/**
 * Starts the evidence read and wraps it at once in a promise that never rejects, so a read that fails or times out
 * after the analysis stopped (text that is not a job description, a failed extract) is never an unhandled rejection.
 */
function startEvidenceRead(deps: JobMatchHandlerDeps): Promise<EvidenceRead> {
  const month = toYearMonth(deps.now());
  return withinTime(
    () => deps.loadEvidence(month),
    evidenceTimeoutMs,
    "Loading the job match evidence",
  ).then(
    (value): EvidenceRead => ({ ok: true, value }),
    (error: unknown): EvidenceRead => ({ ok: false, error }),
  );
}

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
  extractMs: number | null;
  matchMs: number | null;
}

/**
 * The pipeline (ADR 0019): each step returns a result, and the first failure leaves with its name. Extract (the
 * evidence read runs alongside it), stop for text that is not a job description, keep the checkable requirements,
 * wait for the evidence, match. Nothing is repaired, and no step throws for an expected outcome. `onStage` is told
 * when each call begins, for the page.
 */
async function analyse(
  description: string,
  signal: AbortSignal,
  deps: JobMatchHandlerDeps,
  tally: Tally,
  onStage: (stage: AnalysisStage) => void,
): Promise<Result<Analysis, AnalysisFailure>> {
  // A function, not the property: TypeScript would keep `signal.aborted` false after the first check, but the
  // visitor can leave during any await.
  const visitorLeft = () => signal.aborted;
  const add = (usage: TokenUsage) => {
    tally.usage.inputTokens += usage.inputTokens;
    tally.usage.outputTokens += usage.outputTokens;
  };
  const since = (start: Date) => deps.now().getTime() - start.getTime();

  // Started before extract, not after it (ADR 0018, 2026-12-11): the read needs only the month, and the first one after
  // a pause outlasted its limit when it waited for extract. Its result is ignored when no match runs.
  const evidenceRead = startEvidenceRead(deps);

  onStage("extracting");
  const extractStarted = deps.now();
  const extracted = await deps.model.extract(description, signal);
  tally.extractMs = since(extractStarted);
  add(extracted.usage);
  if (!extracted.ok) return fail(`extract:${extracted.failure}`);
  const { isJobDescription, requirements, atLimit } = extracted.value;
  if (!isJobDescription) return ok({ outcome: "not-a-job-description" });

  const checkable = requirements.filter((requirement) => requirement.checkable);
  const forInterview = requirements.filter((requirement) => !requirement.checkable);
  // Nothing a CV can show: no evidence to read, no second call to pay for.
  if (checkable.length === 0) return ok({ outcome: "matched", atLimit, judged: [], forInterview });
  if (visitorLeft()) return fail("aborted");

  onStage("matching");
  const read = await evidenceRead;
  if (!read.ok) {
    // Reported only here, where a match needed it: a failed read for text that is not a job description costs nobody.
    deps.reportError(read.error);
    return fail("evidence:unavailable");
  }
  if (visitorLeft()) return fail("aborted");

  // The match call alone: waiting for the evidence is in `durationMs`, not here.
  const matchStarted = deps.now();
  const matched = await matchAgainstEvidence(checkable, read.value, signal, deps, add);
  tally.matchMs = since(matchStarted);
  if (!matched.ok) return matched;
  return ok({ outcome: "matched", atLimit, judged: matched.value, forInterview });
}

type Judged = (Analysis & { outcome: "matched" })["judged"];

/** The second call's step: match the checkable requirements against the CV's evidence for this month. */
async function matchAgainstEvidence(
  checkable: ExtractedRequirement[],
  evidence: BuiltEvidence,
  signal: AbortSignal,
  deps: JobMatchHandlerDeps,
  add: (usage: TokenUsage) => void,
): Promise<Result<Judged, AnalysisFailure>> {
  const sent = withRequirementIds(checkable);
  const matched = await deps.model.match(sent, evidence, signal);
  add(matched.usage);
  if (!matched.ok) return fail(`match:${matched.failure}`);

  // The check answered every requirement sent exactly once, so each finds its match.
  const checkedOf = new Map(matched.value.map((checked) => [checked.requirementId, checked]));
  return ok(
    sent.flatMap(({ id, requirement }) => {
      const checked = checkedOf.get(id);
      return checked === undefined
        ? []
        : [{ requirement, checked, evidence: shownEvidence(checked.evidenceIds, evidence.views) }];
    }),
  );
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
      similarTo: checked.similarTo,
      evidence,
      checks: { rules: checked.rules, unlisted: checked.unlisted },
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
      rules: checked.rules,
      unlisted: checked.unlisted,
      namedSkills: checked.namedSkills,
    })),
    ...analysis.forInterview.map(({ kind, importance }) => ({
      kind,
      importance,
      checkable: false,
      match: null,
      evidenceIds: [],
      rules: [],
      unlisted: false,
      namedSkills: [],
    })),
  ];
}

/** A refused request is the visitor's to fix: 413 for a body too large, 400 otherwise, with one generic line. */
function refusalResponse(failure: RequestFailure): Response {
  const status = failure === "too-large" ? 413 : 400;
  return Response.json({ error: jobMatchMessages.invalid } satisfies JobMatchError, {
    status,
    headers: noStore,
  });
}

/** The last line of a stream: the result for the page, or the one generic line for any failure after the request. */
function lastLine(result: Result<Analysis, AnalysisFailure>): JobMatchStreamLine {
  return result.ok ? { result: responseOf(result.value) } : { error: jobMatchMessages.unavailable };
}

/**
 * The analysis as the counters see it. A visitor who left is abandoned whatever step noticed it, even when the
 * result was ready: nobody read it.
 */
function statsOf(
  result: Result<Analysis, AnalysisFailure>,
  visitorLeft: boolean,
  inputChars: number,
  timing: AnalysisTiming,
  cost: AnalysisCost,
): AnalysisStats {
  const abandoned: AnalysisStats = { outcome: "abandoned", ...cost };
  if (visitorLeft) return abandoned;
  if (!result.ok) {
    const { failure } = result;
    if (isAbandonment(failure)) return abandoned;
    return { outcome: "failed", failure, inputChars, ...timing, ...cost };
  }
  if (result.value.outcome === "not-a-job-description") {
    return { outcome: "not-a-job-description", inputChars, ...timing, ...cost };
  }
  return {
    outcome: "matched",
    inputChars,
    ...timing,
    atLimit: result.value.atLimit,
    requirements: countedOf(result.value),
    ...cost,
  };
}

/**
 * One job match analysis over HTTP. The request is read first: a refused one is a plain 400 or 413. Then the answer
 * is a stream (`JobMatchStreamLine`): a line when each call begins, so the page can say what is happening, and one
 * last line with the result or the generic error. The counters and the one log line are written when it ends.
 */
export async function handleJobMatchRequest(
  request: Request,
  deps: JobMatchHandlerDeps,
): Promise<Response> {
  const started = deps.now();
  const tally: Tally = {
    usage: { inputTokens: 0, outputTokens: 0 },
    inputChars: 0,
    extractMs: null,
    matchMs: null,
  };
  const finish = (result: Result<Analysis, AnalysisFailure>) => {
    countAndLog(
      result,
      request.signal.aborted,
      tally,
      deps,
      deps.now().getTime() - started.getTime(),
    );
  };

  const parsed = await parseJobMatchRequest(request);
  if (!parsed.ok) {
    finish(fail(`request:${parsed.failure}`));
    return refusalResponse(parsed.failure);
  }
  const { description } = parsed.value;
  tally.inputChars = description.length;

  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (line: JobMatchStreamLine) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
        } catch {
          // The visitor left and the stream is closed: nothing to send it to.
        }
      };
      // Not awaited: `start` returns at once, so each line reaches the visitor as it is sent. Nothing in it may throw
      // out of it: an unhandled rejection is reported nowhere, and a stream never closed keeps the page waiting until
      // the function's time runs out (code review, 2026-12-08). Whatever happens, a last line goes and the stream ends.
      void (async () => {
        let last: JobMatchStreamLine = { error: jobMatchMessages.unavailable };
        try {
          let result: Result<Analysis, AnalysisFailure>;
          try {
            result = await analyse(description, request.signal, deps, tally, (stage) => {
              send({ stage });
            });
          } catch (error) {
            deps.reportError(error);
            result = fail("internal");
          }
          // Counting that fails must not cost the visitor the result.
          try {
            finish(result);
          } catch (error) {
            deps.reportError(error);
          }
          last = lastLine(result);
        } catch (error) {
          deps.reportError(error);
        } finally {
          send(last);
          try {
            controller.close();
          } catch {
            // Already closed by a visitor who left.
          }
        }
      })();
    },
  });
  return new Response(body, { headers: { "Content-Type": streamContentType, ...noStore } });
}

/** The counters and the one log line for an analysis that ended, however it ended. */
function countAndLog(
  result: Result<Analysis, AnalysisFailure>,
  visitorLeft: boolean,
  tally: Tally,
  deps: JobMatchHandlerDeps,
  durationMs: number,
): void {
  const cost: AnalysisCost = {
    ...tally.usage,
    costMicroUsd: costMicroUsd(jobMatchModel, tally.usage),
  };
  const timing: AnalysisTiming = { durationMs, extractMs: tally.extractMs, matchMs: tally.matchMs };
  const stats = statsOf(result, visitorLeft, tally.inputChars, timing, cost);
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
      ...timing,
      ...cost,
    }),
  );
}
