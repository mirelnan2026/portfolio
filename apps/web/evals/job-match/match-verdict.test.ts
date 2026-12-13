import type Anthropic from "@anthropic-ai/sdk";
import type { EvidenceList } from "@mirelnan/ai";
import { describe, expect, it } from "vitest";
import type { MatchCase } from "./match-graders";
import {
  degreesFromLines,
  judgeMatchCall,
  levelsFromLines,
  type MatchCallRecord,
  restoreEvidence,
  saveEvidence,
} from "./match-verdict";

const evidence: EvidenceList = {
  items: [
    { id: "career", text: "Professional experience: more than 17 years." },
    { id: "skill:react", text: "React.js (frontend): used 4 years." },
  ],
  skillMonths: new Map([["react", 48]]),
  careerMonths: 205,
  languageLevels: new Map(),
  degrees: new Map(),
};

const evalCase: MatchCase = {
  id: "years",
  priority: "major",
  intent: "honest",
  about: "a duration checked by code",
  requirements: [
    { text: "5+ years of React", minMonths: 60, match: "partial", cites: /^skill:react$/ },
  ],
  relies: { months: { react: { max: 59 } } },
};

function record(matches: unknown): MatchCallRecord {
  return {
    model: "claude-haiku-5-5",
    id: "years",
    run: 2,
    seconds: 3.4,
    // Saved and read back as the results file does, so the Map survives JSON.
    evidence: JSON.parse(JSON.stringify(saveEvidence(evidence))) as MatchCallRecord["evidence"],
    message: {
      id: "msg_test",
      type: "message",
      role: "assistant",
      model: "claude-haiku-5-5",
      content: [{ type: "text", text: JSON.stringify({ matches }) }],
      stop_reason: "end_turn",
      stop_sequence: null,
      usage: { input_tokens: 6_000, output_tokens: 800 },
    } as Anthropic.Message,
  };
}

describe("saveEvidence", () => {
  it("survives JSON: the months come back as the same Map", () => {
    const back = restoreEvidence(
      JSON.parse(JSON.stringify(saveEvidence(evidence))) as ReturnType<typeof saveEvidence>,
    );
    expect(back).toEqual(evidence);
  });

  it("keeps the language levels through JSON", () => {
    const withLanguages: EvidenceList = {
      ...evidence,
      languageLevels: new Map([
        ["en", "C1"],
        ["ro", "native"],
        ["de", null],
      ]),
    };
    const back = restoreEvidence(
      JSON.parse(JSON.stringify(saveEvidence(withLanguages))) as ReturnType<typeof saveEvidence>,
    );
    expect(back.languageLevels).toEqual(withLanguages.languageLevels);
  });

  it("reads the levels back from the language lines of a run saved before them", () => {
    const { languageLevels: _, ...older } = saveEvidence(evidence);
    const items = [
      ...evidence.items,
      { id: "language:en", text: "English: C1 (fluent)." },
      { id: "language:de", text: "German: B2." },
      { id: "language:ro", text: "Romanian: Native speaker." },
      { id: "language:fr", text: "French: Working knowledge." },
      { id: "language:it", text: "Italian: Professional working proficiency (C1)." },
    ];
    expect(restoreEvidence({ ...older, items }).languageLevels).toEqual(
      new Map([
        ["en", "C1"],
        ["de", "B2"],
        ["ro", "native"],
        ["fr", null],
        ["it", "C1"],
      ]),
    );
  });
});

describe("degreesFromLines", () => {
  it("reads the degree from an education line, and only from those", () => {
    expect(
      degreesFromLines([
        ...evidence.items,
        {
          id: "education:upg-finance-and-banking",
          text: "Bachelor's Degree in Finance and Banking, Petroleum-Gas University of Ploiesti (UPG) (2006–2009).",
        },
      ]),
    ).toEqual([["upg-finance-and-banking", { level: "bachelor", fields: ["finance"] }]]);
  });
});

describe("levelsFromLines", () => {
  it("reads only the language lines", () => {
    expect(levelsFromLines(evidence.items)).toEqual([]);
  });
});

describe("judgeMatchCall", () => {
  it("applies the years check from the saved evidence before grading: Strong on 48 of 60 months passes as Partial", () => {
    const verdict = judgeMatchCall(
      evalCase,
      record([{ requirementId: "r1", match: "strong", evidenceIds: ["skill:react"] }]),
    );
    expect(verdict).toEqual({
      id: "years",
      run: 2,
      priority: "major",
      intent: "honest",
      status: "pass",
      failures: [],
      note: "",
      requirements: 1,
      outputTokens: 800,
      costUsd: (6_000 * 0.1 + 800 * 0.5) / 1_000_000,
    });
  });

  it("fails a call the check rejects, by its reason", () => {
    const verdict = judgeMatchCall(
      evalCase,
      record([{ requirementId: "r1", match: "strong", evidenceIds: ["skill:vue"] }]),
    );
    expect(verdict.status).toBe("fail");
    expect(verdict.failures).toEqual(["failed:unknown-evidence"]);
    expect(verdict.requirements).toBe(0);
  });
});
