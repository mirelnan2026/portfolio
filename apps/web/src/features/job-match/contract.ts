import type {
  EvidenceView,
  MatchLevel,
  RequirementImportance,
  RequirementKind,
  YearsCheck,
} from "@mirelnan/ai";
import type { TokenUsage } from "../../server/model-pricing";
import type { ExtractFailure } from "./extract";
import type { MatchFailure } from "./match";
import type { CallFailure } from "./model";
import type { RequestFailure } from "./request";

/*
 * Job match's contract (ADR 0020): everything that leaves the pipeline, in one place. The response the page reads,
 * the failures by name, and the analysis as the counters see it. The handler builds them, the page and the counters
 * read them, and none of them imports the other.
 */

// The response the page reads (200), and the error body of every other status.

/** A piece of evidence as the page shows it: the data's own words and labels, and where it is on the home page. */
export interface ShownEvidence extends EvidenceView {
  id: string;
  /** A place on the home page (`/#…` or `/?skill=…#…`), or null when the page has none (a personal project). */
  href: string | null;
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

/** The body of every status but 200: one generic line from `messages.ts`, never the reason. */
export interface JobMatchError {
  error: string;
}

// The failures by name (`<step>:<reason>`), counted, never shown.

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
export type Abandonment = Extract<AnalysisFailure, "aborted" | `${string}:aborted`>;

/** The failures the counters record: every one but a visitor who left. */
export type CountedFailure = Exclude<AnalysisFailure, Abandonment>;

// The analysis as the counters see it (`stats.ts`).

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
