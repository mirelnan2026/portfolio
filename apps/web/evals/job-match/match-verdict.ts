import type Anthropic from "@anthropic-ai/sdk";
import type { EvidenceList, SentRequirement } from "@mirelnan/ai";
import {
  cefrLevelSchema,
  type Degree,
  degreeShown,
  languageLevelShown,
  type LanguageLevel,
} from "@mirelnan/domain";
import { type MatchEffort, readMatch } from "@/features/job-match/match";
import { costOf, type EvalModel } from "../budget";
import { gradeMatch, type MatchCase, sentRequirements } from "./match-graders";
import type { Verdict } from "./verdict";

/** The evidence as a results file keeps it: JSON has no Map. */
export interface SavedEvidence {
  items: EvidenceList["items"];
  skillMonths: [string, number][];
  careerMonths: number;
  /** Absent in the runs before the language check (2026-12-13): read back from the language lines then. */
  languageLevels?: [string, LanguageLevel | null][];
  /** Absent in the runs before the degree check (2026-12-13): read back from the education lines then. */
  degrees?: [string, Degree | null][];
}

/** The degrees the education lines show, for a run saved before they were: the line begins with the degree's name. */
export function degreesFromLines(items: SavedEvidence["items"]): [string, Degree | null][] {
  return items.flatMap(({ id, text }) =>
    id.startsWith("education:") ? [[id.slice("education:".length), degreeShown(text)]] : [],
  );
}

/**
 * The levels the language lines show, for a run saved before the levels were: a CEFR level anywhere in the line
 * ("English: C1 (fluent).", "English: Professional working proficiency (C1)." in the first runs), otherwise native
 * when the CV's words say so ("Romanian: Native speaker."), as `languageLevelShown` reads the CV.
 */
export function levelsFromLines(items: SavedEvidence["items"]): [string, LanguageLevel | null][] {
  return items.flatMap(({ id, text }) => {
    if (!id.startsWith("language:")) return [];
    const cefr = /\b([ABC][12])\b/.exec(text)?.[1];
    const level = cefrLevelSchema.safeParse(cefr);
    return [
      [
        id.slice("language:".length),
        level.success ? level.data : languageLevelShown({ cefrLevel: null, proficiency: text }),
      ],
    ];
  });
}

export function saveEvidence(evidence: EvidenceList): SavedEvidence {
  return {
    items: evidence.items,
    skillMonths: [...evidence.skillMonths],
    careerMonths: evidence.careerMonths,
    languageLevels: [...evidence.languageLevels],
    degrees: [...evidence.degrees],
  };
}

export function restoreEvidence(saved: SavedEvidence): EvidenceList {
  return {
    items: saved.items,
    skillMonths: new Map(saved.skillMonths),
    careerMonths: saved.careerMonths,
    languageLevels: new Map(saved.languageLevels ?? levelsFromLines(saved.items)),
    degrees: new Map(saved.degrees ?? degreesFromLines(saved.items)),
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
    requirements: outcome.ok ? outcome.value.length : 0,
    outputTokens: record.message.usage.output_tokens,
    costUsd: costOf(record.model, record.message.usage),
  };
}
