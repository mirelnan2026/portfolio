import { cleanDescription, descriptionLimits } from "@mirelnan/ai";
import type { JobMatchReply } from "./client";
import type { InterviewItem, ResultRow } from "./contract";
import { type PageImportance, startingImportance } from "./coverage";
import { groupRows, type MatchGroup } from "./groups";
import type { JobMatchPageFailure } from "./messages";

/** The result on the page, with the cleaned text it answered (an unchanged text is never analysed again). */
export type ShownResult =
  | { outcome: "not-a-job-description"; analysedText: string }
  | {
      outcome: "matched";
      analysedText: string;
      atLimit: boolean;
      rows: ResultRow[];
      forInterview: InterviewItem[];
      /** Grouped once, when the result arrived: a changed importance never moves a row (WCAG 3.2.2). */
      groups: MatchGroup[];
      /** Each row's importance, at the row's index in `rows`; the visitor's to change. */
      importances: PageImportance[];
    };

interface Shared {
  /** The field, as typed. */
  text: string;
  /** The last result, kept while a new analysis runs and after one fails (the visitor's reading is not lost). */
  shown: ShownResult | null;
}

/** The panel's state: one union, so a failure and a running request can never be on the page at once. */
export type JobMatchState =
  | (Shared & { status: "idle" })
  | (Shared & { status: "analysing"; requestId: number; sentText: string })
  | (Shared & { status: "failed"; failure: JobMatchPageFailure });

export type JobMatchAction =
  | { type: "edited"; text: string }
  /** The caller gives each request a new id, so a late reply to an older one is ignored. */
  | { type: "started"; requestId: number }
  | { type: "cancelled" }
  | { type: "replied"; requestId: number; reply: JobMatchReply }
  | { type: "importance-set"; index: number; importance: PageImportance };

export const initialJobMatchState: JobMatchState = { status: "idle", text: "", shown: null };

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
  if (cleaned === state.shown?.analysedText) return "unchanged";
  return null;
}

function shownFrom(
  reply: Extract<JobMatchReply, { ok: true }>["value"],
  analysedText: string,
): ShownResult {
  if (reply.outcome === "not-a-job-description") return { outcome: reply.outcome, analysedText };
  return {
    outcome: "matched",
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
        requestId: action.requestId,
        sentText: cleanDescription(state.text),
      };

    case "cancelled":
      if (state.status !== "analysing") return state;
      return { status: "idle", text: state.text, shown: state.shown };

    case "replied": {
      if (state.status !== "analysing" || state.requestId !== action.requestId) return state;
      const { reply } = action;
      const base = { text: state.text, shown: state.shown };
      if (reply.ok)
        return { status: "idle", text: state.text, shown: shownFrom(reply.value, state.sentText) };
      if (reply.failure === "aborted") return { status: "idle", ...base };
      return { status: "failed", ...base, failure: reply.failure };
    }

    case "importance-set": {
      const { shown } = state;
      if (shown?.outcome !== "matched" || shown.importances[action.index] === undefined)
        return state;
      const importances = shown.importances.with(action.index, action.importance);
      return { ...state, shown: { ...shown, importances } };
    }
  }
}
