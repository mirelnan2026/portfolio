import type Anthropic from "@anthropic-ai/sdk";
import type { EvidenceList, SentRequirement } from "@mirelnan/ai";
import { type MatchEffort, readMatch } from "../../src/features/job-match/match";
import { costOf, type EvalModel } from "../budget";
import { gradeMatch, type MatchCase, sentRequirements } from "./match-graders";
import type { Verdict } from "./verdict";

/** The evidence as a results file keeps it: JSON has no Map. */
export interface SavedEvidence {
  items: EvidenceList["items"];
  skillMonths: [string, number][];
  careerMonths: number;
}

export function saveEvidence(evidence: EvidenceList): SavedEvidence {
  return {
    items: evidence.items,
    skillMonths: [...evidence.skillMonths],
    careerMonths: evidence.careerMonths,
  };
}

export function restoreEvidence(saved: SavedEvidence): EvidenceList {
  return {
    items: saved.items,
    skillMonths: new Map(saved.skillMonths),
    careerMonths: saved.careerMonths,
  };
}

/**
 * One match call as the results file keeps it: the raw response and the evidence it was judged against, so a later
 * grader or check can judge it again for free, even after the CV changed.
 */
export interface MatchCallRecord {
  model: EvalModel;
  id: string;
  run: number;
  seconds: number;
  evidence: SavedEvidence;
  /** The effort the call was sent with. Absent in the first runs, which used production's (medium). */
  effort?: MatchEffort;
  /** The requirements as sent, so a comparison names them as the model read them. Absent in the first runs. */
  sent?: SentRequirement[];
  message: Anthropic.Message;
}

/**
 * Judges one saved match call: read and checked as production does (`readMatch`, the years check included), then the
 * case's graders. No output token limit yet: the first runs measure the output, and the limit is sized from it.
 */
export function judgeMatchCall(evalCase: MatchCase, record: MatchCallRecord): Verdict {
  const outcome = readMatch(
    record.message,
    sentRequirements(evalCase),
    restoreEvidence(record.evidence),
  );
  const failures = gradeMatch(evalCase, outcome);
  return {
    id: evalCase.id,
    run: record.run,
    priority: evalCase.priority,
    intent: evalCase.intent,
    status: failures.length === 0 ? "pass" : "fail",
    failures,
    note: "",
    requirements: outcome.ok ? outcome.matches.length : 0,
    outputTokens: record.message.usage.output_tokens,
    costUsd: costOf(record.model, record.message.usage),
  };
}
