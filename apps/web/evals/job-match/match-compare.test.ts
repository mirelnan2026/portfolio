import type Anthropic from "@anthropic-ai/sdk";
import type { RequirementMatch } from "@mirelnan/ai";
import { describe, expect, it } from "vitest";
import { comparisonText, tallyRun } from "./match-compare";
import type { MatchCase } from "./match-graders";
import type { MatchCallRecord } from "./match-verdict";

const evalCase: MatchCase = {
  id: "neighbouring",
  priority: "major",
  intent: "honest",
  about: "a test case",
  requirements: [
    { text: "Vue.js", match: ["partial", "missing"] },
    { text: "React", match: "strong" },
  ],
  relies: { has: ["skill:react"] },
};

const evidence = {
  items: [{ id: "skill:react", text: "React: used 4 years." }],
  skillMonths: [],
  careerMonths: 0,
};

function record(matches: RequirementMatch[] | "cut-off", sentTexts?: string[]): MatchCallRecord {
  return {
    model: "claude-haiku-5-5",
    id: evalCase.id,
    run: 1,
    seconds: 1,
    evidence,
    ...(sentTexts && {
      sent: sentTexts.map((text, index) => ({
        id: `r${String(index + 1)}`,
        requirement: {
          text,
          kind: "technology",
          importance: "required",
          minMonths: null,
          checkable: true,
        },
      })),
    }),
    message: {
      content: [{ type: "text", text: matches === "cut-off" ? "{" : JSON.stringify({ matches }) }],
      stop_reason: matches === "cut-off" ? "max_tokens" : "end_turn",
      usage: { input_tokens: 1, output_tokens: 1 },
    } as Anthropic.Message,
  };
}

const answer = (vue: RequirementMatch["match"]): RequirementMatch[] => [
  { requirementId: "r1", match: vue, evidenceIds: vue === "missing" ? [] : ["skill:react"] },
  { requirementId: "r2", match: "strong", evidenceIds: ["skill:react"] },
];

describe("tallyRun", () => {
  it("counts each requirement's levels and the calls that pass today's graders", () => {
    const tally = tallyRun(
      [record(answer("partial")), record(answer("missing")), record(answer("strong"))],
      [evalCase],
    );
    const neighbouring = tally.get("neighbouring");
    expect(neighbouring?.calls).toBe(3);
    expect(neighbouring?.passed).toBe(2);
    expect(neighbouring?.outcomes.get("Vue.js")).toEqual(
      new Map([
        ["partial", 1],
        ["missing", 1],
        ["strong", 1],
      ]),
    );
  });

  it("counts every requirement of a rejected call as failed", () => {
    const tally = tallyRun([record("cut-off")], [evalCase]);
    expect(tally.get("neighbouring")?.outcomes.get("React")).toEqual(new Map([["failed", 1]]));
    expect(tally.get("neighbouring")?.passed).toBe(0);
  });

  it("names a requirement by the text it was sent with, when the record keeps it", () => {
    const tally = tallyRun([record(answer("partial"), ["Vue 3", "React"])], [evalCase]);
    expect([...(tally.get("neighbouring")?.outcomes.keys() ?? [])]).toEqual(["Vue 3", "React"]);
  });

  it("marks a case whose requirements grew after a run that did not save them, instead of counting failures", () => {
    const oneAnswer: RequirementMatch[] = [
      { requirementId: "r1", match: "missing", evidenceIds: [] },
    ];
    const tally = tallyRun([record(oneAnswer)], [evalCase]).get("neighbouring");
    expect(tally?.changed).toBe(true);
    expect(tally?.outcomes.size).toBe(0);
    const now = tallyRun([record(answer("missing"))], [evalCase]);
    expect(comparisonText(tallyRun([record(oneAnswer)], [evalCase]), now)).toContain(
      "neighbouring               requirements changed since the earlier run: not compared",
    );
  });

  it("leaves out a case that no longer exists", () => {
    expect(tallyRun([record(answer("partial"))], []).size).toBe(0);
  });
});

describe("comparisonText", () => {
  it("lists only the requirements whose levels moved, as shares, so 3 repeats compare with 1", () => {
    const before = tallyRun(
      [record(answer("partial")), record(answer("missing")), record(answer("partial"))],
      [evalCase],
    );
    const after = tallyRun([record(answer("partial"))], [evalCase]);
    expect(comparisonText(before, after)).toBe(
      [
        "neighbouring               passed   3/3 -> 1/1",
        "    Vue.js: partial 2, missing 1 -> partial 1",
        "1 requirements answered differently",
        "",
      ].join("\n"),
    );
  });

  it("shows nothing moved when the shares are the same over different repeats", () => {
    const before = tallyRun([record(answer("partial")), record(answer("partial"))], [evalCase]);
    const after = tallyRun([record(answer("partial"))], [evalCase]);
    expect(comparisonText(before, after)).toContain("0 requirements answered differently");
  });

  it("names the cases only one run has", () => {
    const tally = tallyRun([record(answer("partial"))], [evalCase]);
    expect(comparisonText(tally, new Map())).toContain("only before: neighbouring");
    expect(comparisonText(new Map(), tally)).toContain("only after: neighbouring");
  });
});
