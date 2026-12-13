import type Anthropic from "@anthropic-ai/sdk";
import {
  buildMatchPrompt,
  type EvidenceList,
  type ExtractedRequirement,
  type RequirementMatch,
  type SentRequirement,
} from "@mirelnan/ai";
import { describe, expect, it } from "vitest";
import { jobMatchModel } from "./extract";
import { matchRequest, matchRequestSettings, readMatch } from "./match";

const requirement = (overrides: Partial<ExtractedRequirement> = {}): ExtractedRequirement => ({
  text: "React",
  kind: "technology",
  importance: "required",
  minMonths: null,
  checkable: true,
  ...overrides,
});

const sent: SentRequirement[] = [
  { id: "r1", requirement: requirement({ text: "5+ years of React", minMonths: 60 }) },
  { id: "r2", requirement: requirement({ text: "GraphQL" }) },
];

const evidence: EvidenceList = {
  items: [
    { id: "career", text: "Professional experience: more than 10 years across 4 roles." },
    { id: "skill:react", text: "React (frontend): used 4 years, in roles at JWP Connatix." },
  ],
  skillMonths: new Map([["react", 48]]),
  careerMonths: 130,
  languageLevels: new Map(),
  degrees: new Map(),
};

function response(
  content: Anthropic.ContentBlock[],
  stopReason: Anthropic.Message["stop_reason"] = "end_turn",
): Anthropic.Message {
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: jobMatchModel,
    content,
    stop_reason: stopReason,
    stop_sequence: null,
    usage: { input_tokens: 3_000, output_tokens: 400 },
  } as Anthropic.Message;
}

const text = (value: string) => ({ type: "text", text: value }) as Anthropic.TextBlock;
const answer = (matches: RequirementMatch[]) => response([text(JSON.stringify({ matches }))]);
const usage = { inputTokens: 3_000, outputTokens: 400 };

describe("matchRequest", () => {
  const request = matchRequest(sent, evidence);

  it("sends the fixed prompt as the system prompt, and the evidence and requirements in the user message", () => {
    expect(request.system).toBe(buildMatchPrompt());
    expect(request.messages).toHaveLength(1);
    const content = request.messages[0]?.content;
    expect(content).toContain('<item id="skill:react">React (frontend): used 4 years');
    expect(content).toContain('<requirement id="r1">5+ years of React</requirement>');
    expect(content).toContain('<requirement id="r2">GraphQL</requirement>');
  });

  it("uses production's model, token limit and effort, and asks for the result's shape", () => {
    expect(request.model).toBe(jobMatchModel);
    expect(request.max_tokens).toBe(matchRequestSettings.max_tokens);
    expect(request.output_config?.effort).toBe("medium");
    expect(request.output_config?.format?.type).toBe("json_schema");
  });

  // Owner decision, 2026-12-06: the call writes no text about the owner.
  it("asks for a level and evidence ids per requirement, and no text", () => {
    const schema = JSON.stringify(request.output_config?.format?.schema);
    expect(schema).toContain('"requirementId"');
    expect(schema).toContain('"evidenceIds"');
    expect(schema).not.toContain('"note"');
  });

  it("takes another model only when one is passed", () => {
    expect(matchRequest(sent, evidence, "claude-sonnet-5-5").model).toBe("claude-sonnet-5-5");
  });

  it("takes another effort only when one is passed, for the evaluations' experiment", () => {
    expect(matchRequest(sent, evidence, jobMatchModel, "high").output_config?.effort).toBe("high");
    expect(matchRequest(sent, evidence).output_config?.effort).toBe("medium");
  });
});

describe("readMatch", () => {
  it("returns the checked matches in the order sent, with the years check applied", () => {
    const outcome = readMatch(
      answer([
        { requirementId: "r2", match: "missing", evidenceIds: [] },
        { requirementId: "r1", match: "strong", evidenceIds: ["skill:react"] },
      ]),
      sent,
      evidence,
    );
    expect(outcome).toEqual({
      usage,
      ok: true,
      value: [
        // 48 months of React against the 60 asked: Strong becomes Partial, by code.
        {
          requirementId: "r1",
          match: "partial",
          evidenceIds: ["skill:react"],
          years: { asked: 60, shown: 48 },
          similarTo: [],
          rules: ["years"],
          namedSkills: ["react"],
          unlisted: false,
        },
        {
          requirementId: "r2",
          match: "missing",
          evidenceIds: [],
          years: null,
          similarTo: [],
          rules: [],
          namedSkills: [],
          unlisted: true,
        },
      ],
    });
  });

  it.each([
    ["a cut-off answer", response([text("{")], "max_tokens"), "max-tokens"],
    ["a refusal", response([], "refusal"), "refusal"],
    ["text that is not JSON", response([text("All strong.")]), "invalid-json"],
    [
      "a note, which the page would show as text about the owner",
      response([
        text(
          JSON.stringify({
            matches: [
              {
                requirementId: "r1",
                match: "strong",
                evidenceIds: ["skill:react"],
                note: "Led it.",
              },
            ],
          }),
        ),
      ]),
      "schema",
    ],
    [
      "a requirement nobody sent",
      answer([
        { requirementId: "r1", match: "missing", evidenceIds: [] },
        { requirementId: "r2", match: "missing", evidenceIds: [] },
        { requirementId: "r9", match: "missing", evidenceIds: [] },
      ]),
      "unknown-requirement",
    ],
    [
      "a requirement left unanswered",
      answer([{ requirementId: "r1", match: "missing", evidenceIds: [] }]),
      "unanswered-requirement",
    ],
    [
      "an evidence id the list does not hold",
      answer([
        { requirementId: "r1", match: "strong", evidenceIds: ["skill:kubernetes"] },
        { requirementId: "r2", match: "missing", evidenceIds: [] },
      ]),
      "unknown-evidence",
    ],
    [
      "a Strong without evidence",
      answer([
        { requirementId: "r1", match: "strong", evidenceIds: [] },
        { requirementId: "r2", match: "missing", evidenceIds: [] },
      ]),
      "match-without-evidence",
    ],
  ] as const)(
    "rejects %s, never repaired, and still counts its tokens",
    (_name, message, failure) => {
      expect(readMatch(message, sent, evidence)).toEqual({ usage, ok: false, failure });
    },
  );
});
