import { cleanDescription, descriptionLimits } from "@mirelnan/ai";
import type { JobMatchReply } from "./client";
import type { AnalysisStage, InterviewItem, ResultRow } from "./contract";
import { type PageImportance, startingImportance } from "./coverage";
import { groupRows, type MatchGroup } from "./groups";
import type { JobMatchPageFailure } from "./messages";

/** The result on the page, with the cleaned text it answered (an unchanged text is never analysed again). */
export interface ShownResult {
  analysedText: string;
  atLimit: boolean;
  rows: ResultRow[];
  forInterview: InterviewItem[];
  /** Grouped once, when the result arrived: a changed importance never moves a row (WCAG 3.2.2). */
  groups: MatchGroup[];
  /** Each row's importance, at the row's index in `rows`; the visitor's to change. */
  importances: PageImportance[];
}

interface Shared {
  /** The field, as typed. */
  text: string;
  /**
   * The last result. Kept while a new analysis runs, though the page hides it then (it would be read as the new one's),
   * and shown again after a failure, a cancel or a text that is not a job description: the visitor's reading,
   * importances included, is not lost. Only a new result replaces it (ADR 0018, 2026-12-08).
   */
  shown: ShownResult | null;
  /** The result came back after a request that gave none: the page says which description it answered. */
  restored: boolean;
  /**
   * The cleaned text the last reply answered as not a job description, until the next request starts: it is not sent
   * again (its answer would be the same fixed reply), and while it stands the page says so above the earlier result.
   */
  rejected: string | null;
}

/** The panel's state: one union, so a failure and a running request can never be on the page at once. */
export type JobMatchState =
  | (Shared & { status: "idle" })
  | (Shared & {
      status: "analysing";
      requestId: number;
      sentText: string;
      /** What the route said it is doing; null until its first line arrives. */
      stage: AnalysisStage | null;
    })
  | (Shared & { status: "failed"; failure: JobMatchPageFailure });

export type JobMatchAction =
  | { type: "edited"; text: string }
  /** The caller gives each request a new id, so a late reply to an older one is ignored. */
  | { type: "started"; requestId: number }
  | { type: "stage-reached"; requestId: number; stage: AnalysisStage }
  | { type: "cancelled" }
  | { type: "replied"; requestId: number; reply: JobMatchReply }
  | { type: "importance-set"; index: number; importance: PageImportance };

export const initialJobMatchState: JobMatchState = {
  status: "idle",
  text: "",
  shown: null,
  restored: false,
  rejected: null,
};

/**
 * The characters the counter shows: those of the cleaned text, as the route counts them, so the counter never says
 * a description fits when the route would refuse it (invisible characters, CRLF and the ends do not count).
 */
export function characterCount(text: string): number {
  return cleanDescription(text).length;
}

/** Why "Analyse the match" cannot run now; the page says it next to the button (`aria-disabled`). */
export type AnalyseBlocker = "running" | "empty" | "too-short" | "too-long" | "unchanged";

export function analyseBlocker(state: JobMatchState): AnalyseBlocker | null {
  if (state.status === "analysing") return "running";
  const cleaned = cleanDescription(state.text);
  if (cleaned.length === 0) return "empty";
  if (cleaned.length < descriptionLimits.minLength) return "too-short";
  if (cleaned.length > descriptionLimits.maxLength) return "too-long";
  if (cleaned === state.shown?.analysedText || cleaned === state.rejected) return "unchanged";
  return null;
}

/**
 * Whether the page says that the result on it answered an earlier description: it came back after a request that gave
 * none, and the field no longer holds the text it answered. Never while an analysis runs: starting one clears
 * `restored` (and the page hides the result then).
 */
export function showsEarlierResult(state: JobMatchState): boolean {
  if (!state.restored || state.shown === null) return false;
  return cleanDescription(state.text) !== state.shown.analysedText;
}

function shownFrom(
  reply: Extract<Extract<JobMatchReply, { ok: true }>["value"], { outcome: "matched" }>,
  analysedText: string,
): ShownResult {
  return {
    analysedText,
    atLimit: reply.atLimit,
    rows: reply.rows,
    forInterview: reply.forInterview,
    groups: groupRows(reply.rows),
    importances: reply.rows.map((row) => startingImportance(row.importance)),
  };
}

export function jobMatchReducer(state: JobMatchState, action: JobMatchAction): JobMatchState {
  switch (action.type) {
    case "edited":
      return { ...state, text: action.text };

    case "started":
      if (analyseBlocker(state) !== null) return state;
      return {
        status: "analysing",
        text: state.text,
        shown: state.shown,
        restored: false,
        stage: null,
        // The rejection answered the text sent before: it is not this request's, so a cancel does not bring it back.
        rejected: null,
        requestId: action.requestId,
        sentText: cleanDescription(state.text),
      };

    case "stage-reached":
      if (state.status !== "analysing" || state.requestId !== action.requestId) return state;
      return { ...state, stage: action.stage };

    case "cancelled":
      if (state.status !== "analysing") return state;
      return {
        status: "idle",
        text: state.text,
        shown: state.shown,
        restored: state.shown !== null,
        rejected: state.rejected,
      };

    case "replied": {
      if (state.status !== "analysing" || state.requestId !== action.requestId) return state;
      const { reply } = action;
      // No new result: the earlier one comes back, marked as answering an earlier description.
      const base = {
        text: state.text,
        shown: state.shown,
        restored: state.shown !== null,
        rejected: state.rejected,
      };
      if (reply.ok) {
        const { value } = reply;
        // Not a job description: the earlier result comes back under the alert, as after a failure.
        if (value.outcome === "not-a-job-description")
          return { status: "idle", ...base, rejected: state.sentText };
        return {
          status: "idle",
          ...base,
          shown: shownFrom(value, state.sentText),
          restored: false,
          rejected: null,
        };
      }
      if (reply.failure === "aborted") return { status: "idle", ...base };
      return { status: "failed", ...base, failure: reply.failure };
    }

    case "importance-set": {
      const { shown } = state;
      if (shown?.importances[action.index] === undefined) return state;
      const importances = shown.importances.with(action.index, action.importance);
      return { ...state, shown: { ...shown, importances } };
    }
  }
}
