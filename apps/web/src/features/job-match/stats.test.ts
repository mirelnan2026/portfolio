import { describe, expect, it, vi } from "vitest";
import type { AnalysisStats, CountedRequirement } from "./contract";

vi.mock("server-only", () => ({}));

const { analysisFields, createJobMatchStats, durationBand } = await import("./stats");
const { statsTtlSeconds } = await import("@/server/stats-store");

const cost = { inputTokens: 10_500, outputTokens: 1_100, costMicroUsd: 3_200 };

const counted = (overrides: Partial<CountedRequirement> = {}): CountedRequirement => ({
  kind: "technology",
  importance: "required",
  checkable: true,
  match: "strong",
  evidenceIds: ["skill:react"],
  rules: [],
  unlisted: false,
  namedSkills: [],
  ...overrides,
});

const matched = (requirements: CountedRequirement[], atLimit = false): AnalysisStats => ({
  outcome: "matched",
  inputChars: 4_200,
  durationMs: 6_300,
  extractMs: 2_100,
  matchMs: 4_100,
  atLimit,
  requirements,
  ...cost,
});

describe("analysisFields", () => {
  it("counts an analysis: its requirements by label, match and kind, the records cited, its size, time and cost", () => {
    expect(
      analysisFields(
        matched([
          counted({ evidenceIds: ["skill:react", "highlight:jwp-connatix:0"] }),
          counted({
            match: "partial",
            kind: "leadership",
            evidenceIds: ["highlight:jwp-connatix:0"],
          }),
          counted({ match: "missing", importance: "nice-to-have", evidenceIds: [] }),
          counted({ kind: "logistics", checkable: false, match: null, evidenceIds: [] }),
        ]),
      ),
    ).toEqual({
      ...cost,
      "outcome:matched": 1,
      requests: 1,
      inputChars: 4_200,
      durationMs: 6_300,
      "duration:<15s": 1,
      "extract:runs": 1,
      "extract:ms": 2_100,
      "match:runs": 1,
      "match:ms": 4_100,
      requirements: 4,
      "importance:required": 3,
      "importance:nice-to-have": 1,
      notCheckable: 1,
      "strong:required": 1,
      "partial:required": 1,
      "missing:nice-to-have": 1,
      "partialKind:leadership": 1,
      "missingKind:technology": 1,
      "evidence:skill:react": 1,
      "evidence:highlight:jwp-connatix:0": 1,
    });
  });

  it("counts the signals: each rule that changed a row, an unlisted technology by kind and match, a CV skill named but Missing", () => {
    const fields = analysisFields(
      matched([
        counted({ rules: ["named-skill", "years"], namedSkills: ["react"], match: "partial" }),
        counted({ rules: ["years"], namedSkills: ["react"], match: "partial" }),
        counted({ match: "missing", evidenceIds: [], namedSkills: ["react", "aws"] }),
        counted({ match: "missing", evidenceIds: [], unlisted: true }),
        counted({ kind: "practice", match: "partial", unlisted: true }),
        // Never judged: its flags are never counted, whatever they say.
        counted({
          checkable: false,
          match: null,
          evidenceIds: [],
          unlisted: true,
          namedSkills: ["vue"],
        }),
      ]),
    );
    expect(
      Object.fromEntries(
        Object.entries(fields).filter(([key]) => /^(rule|unlisted|missingSkill):/.test(key)),
      ),
    ).toEqual({
      "rule:named-skill": 1,
      "rule:years": 2,
      "unlisted:technology:missing": 1,
      "unlisted:practice:partial": 1,
      "missingSkill:react": 1,
      "missingSkill:aws": 1,
    });
  });

  it("counts a CV skill named only when the row is Missing", () => {
    const fields = analysisFields(matched([counted({ namedSkills: ["react"] })]));
    expect(Object.keys(fields).some((key) => key.startsWith("missingSkill:"))).toBe(false);
  });

  it("counts a record cited by several rows once: in how many analyses it was cited", () => {
    const fields = analysisFields(
      matched([
        counted({ evidenceIds: ["skill:react"] }),
        counted({ evidenceIds: ["skill:react"] }),
      ]),
    );
    expect(fields["evidence:skill:react"]).toBe(1);
    expect(fields["strong:required"]).toBe(2);
  });

  it("counts a list at the limit, and adds no field when it is not", () => {
    expect(analysisFields(matched([counted()], true))).toHaveProperty("atLimit", 1);
    expect(analysisFields(matched([counted()]))).not.toHaveProperty("atLimit");
  });

  it("counts a failure by its step and reason", () => {
    expect(
      analysisFields({
        outcome: "failed",
        failure: "match:unknown-evidence",
        inputChars: 4_200,
        durationMs: 5_000,
        extractMs: 1_000,
        matchMs: 3_900,
        ...cost,
      }),
    ).toEqual({
      ...cost,
      "outcome:failed": 1,
      "failed:match:unknown-evidence": 1,
      requests: 1,
      inputChars: 4_200,
      durationMs: 5_000,
      "duration:<15s": 1,
      "extract:runs": 1,
      "extract:ms": 1_000,
      "match:runs": 1,
      "match:ms": 3_900,
    });
  });

  it("counts text that is not a job description with its size, time and cost, and no requirements", () => {
    expect(
      analysisFields({
        outcome: "not-a-job-description",
        inputChars: 900,
        durationMs: 2_000,
        extractMs: 1_900,
        matchMs: null,
        ...cost,
      }),
    ).toEqual({
      ...cost,
      "outcome:not-a-job-description": 1,
      requests: 1,
      inputChars: 900,
      durationMs: 2_000,
      "duration:<15s": 1,
      // No match call ran: nothing for it, so its average divides by the analyses that ran it.
      "extract:runs": 1,
      "extract:ms": 1_900,
    });
  });

  it("counts a visitor who left only as abandoned, with its cost, outside the requests", () => {
    expect(analysisFields({ outcome: "abandoned", ...cost })).toEqual({
      ...cost,
      "outcome:abandoned": 1,
    });
  });

  it("counts a request refused before any call with its time, and no band nor call's time", () => {
    const fields = analysisFields({
      outcome: "failed",
      failure: "request:too-short",
      inputChars: 0,
      durationMs: 3,
      extractMs: null,
      matchMs: null,
      ...cost,
    });
    expect(fields).toMatchObject({ durationMs: 3 });
    expect(Object.keys(fields).filter((key) => /^(extract|match|duration):/.test(key))).toEqual([]);
  });

  it.each([
    [0, "duration:<15s"],
    [14_999, "duration:<15s"],
    [15_000, "duration:15-30s"],
    [29_999, "duration:15-30s"],
    [30_000, "duration:30-45s"],
    [44_999, "duration:30-45s"],
    [45_000, "duration:45s+"],
    [150_000, "duration:45s+"],
  ])("puts %i ms in %s", (ms, band) => {
    expect(durationBand(ms)).toBe(band);
  });

  it("counts an empty job description as an analysis with no requirements", () => {
    expect(analysisFields(matched([]))).toMatchObject({ requests: 1, requirements: 0 });
  });
});

describe("createJobMatchStats", () => {
  function counters() {
    const writes: { key: string; fields: Record<string, number>; ttl: number }[] = [];
    const pending: Promise<unknown>[] = [];
    const stats = createJobMatchStats({
      store: {
        increment(key, fields, ttl) {
          writes.push({ key, fields: { ...fields }, ttl });
          return Promise.resolve();
        },
      },
      environment: "preview",
      now: () => new Date("2026-12-07T10:00:00.000Z"),
      waitUntil: (promise) => pending.push(promise),
      reportError: vi.fn(),
    });
    return { stats, writes, pending };
  }

  it("writes an analysis to job match's own hash for the day", async () => {
    const { stats, writes, pending } = counters();
    stats.recordAnalysis({ outcome: "abandoned", ...cost });
    await Promise.all(pending);
    expect(writes).toEqual([
      {
        key: "jobmatch:stats:preview:2026-12-07",
        fields: { ...cost, "outcome:abandoned": 1 },
        ttl: statsTtlSeconds,
      },
    ]);
  });

  it("counts each rate limit by name", async () => {
    const { stats, writes, pending } = counters();
    stats.recordLimit("minute");
    stats.recordLimit("day");
    stats.recordLimit("global");
    await Promise.all(pending);
    expect(writes.map(({ fields }) => fields)).toEqual([
      { "limited:minute": 1 },
      { "limited:day": 1 },
      { "limited:global": 1 },
    ]);
  });
});
