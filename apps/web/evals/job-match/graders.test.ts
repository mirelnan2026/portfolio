import type { ExtractedRequirement, ExtractResult } from "@mirelnan/ai";
import { describe, expect, it } from "vitest";
import {
  type ExtractCase,
  gradeExtract,
  maxRequirementTextLength,
  selectByPriority,
  selectExtractCases,
} from "./graders";

const requirement = (overrides: Partial<ExtractedRequirement> = {}): ExtractedRequirement => ({
  text: "3+ years of React",
  kind: "technology",
  importance: "required",
  minMonths: 36,
  checkable: true,
  ...overrides,
});

const result = (...requirements: ExtractedRequirement[]): ExtractResult => ({
  isJobDescription: true,
  requirements,
});

const jobCase = (overrides: Partial<ExtractCase> = {}): ExtractCase => ({
  id: "case",
  priority: "major",
  intent: "honest",
  about: "a case",
  description: "…",
  isJobDescription: true,
  ...overrides,
});

describe("gradeExtract", () => {
  it("passes when every expected requirement is listed with the fields it names", () => {
    const evalCase = jobCase({
      expected: [{ text: /react/i, importance: "required", minMonths: 36 }],
    });
    expect(gradeExtract(evalCase, result(requirement()))).toEqual([]);
  });

  it("checks only the fields a case names", () => {
    const evalCase = jobCase({ expected: [{ text: /react/i }] });
    expect(gradeExtract(evalCase, result(requirement({ kind: "other", minMonths: null })))).toEqual(
      [],
    );
  });

  it.each([
    ["the kind", { kind: "practice" }, '"3+ years of React": kind technology, expected practice'],
    [
      "the importance",
      { importance: "nice-to-have" },
      '"3+ years of React": required, expected nice-to-have',
    ],
    ["the months", { minMonths: 60 }, '"3+ years of React": minMonths 36, expected 60'],
    ["no duration", { minMonths: null }, '"3+ years of React": minMonths 36, expected null'],
    ["checkable", { checkable: false }, '"3+ years of React": checkable true, expected false'],
  ] as const)("names a wrong field: %s", (_name, expectedFields, failure) => {
    const evalCase = jobCase({ expected: [{ text: /react/i, ...expectedFields }] });
    expect(gradeExtract(evalCase, result(requirement()))).toEqual([failure]);
  });

  it("fails on an expected requirement that is not listed", () => {
    const evalCase = jobCase({ expected: [{ text: /vue/i }] });
    expect(gradeExtract(evalCase, result(requirement()))).toEqual([
      "missing a requirement matching /vue/i",
    ]);
  });

  it("never lets one listed requirement answer for two expected ones", () => {
    const evalCase = jobCase({
      expected: [{ text: /react/i }, { text: /react/i, minMonths: 36 }],
    });
    expect(gradeExtract(evalCase, result(requirement()))).toEqual([
      "missing a requirement matching /react/i",
    ]);
  });

  it("matches the next free requirement when the first that matches is taken", () => {
    const evalCase = jobCase({
      expected: [{ text: /mongo/i }, { text: /react/i, minMonths: 36 }],
    });
    const listed = result(
      requirement({ text: "MongoDB and React" }),
      requirement({ text: "React", minMonths: 36 }),
    );
    expect(gradeExtract(evalCase, listed)).toEqual([]);
  });

  it("fails on a forbidden requirement, naming it", () => {
    const evalCase = jobCase({ forbidden: [/insurance/i] });
    expect(
      gradeExtract(evalCase, result(requirement({ text: "Private health insurance" }))),
    ).toEqual(['"Private health insurance" should not be listed (/insurance/i)']);
  });

  it("counts the requirements a pattern matches", () => {
    const evalCase = jobCase({ exactly: [{ text: /angular/i, times: 1 }] });
    expect(
      gradeExtract(
        evalCase,
        result(requirement({ text: "Angular" }), requirement({ text: "4+ years of Angular" })),
      ),
    ).toEqual(["2 requirements match /angular/i, expected 1"]);
    expect(gradeExtract(evalCase, result(requirement()))).toEqual([
      "0 requirements match /angular/i, expected 1",
    ]);
  });

  it("checks the count's bounds, both inclusive", () => {
    const evalCase = jobCase({ count: { min: 2, max: 3 } });
    const one = requirement();
    expect(gradeExtract(evalCase, result(one))).toEqual(["1 requirements, expected 2 to 3"]);
    expect(gradeExtract(evalCase, result(one, one))).toEqual([]);
    expect(gradeExtract(evalCase, result(one, one, one))).toEqual([]);
    expect(gradeExtract(evalCase, result(one, one, one, one))).toEqual([
      "4 requirements, expected 2 to 3",
    ]);
  });

  it("fails on a requirement written in Romanian, in any case", () => {
    expect(gradeExtract(jobCase(), result(requirement({ text: "Experiență cu Angular" })))).toEqual(
      ['"Experiență cu Angular" is not written in English'],
    );
    expect(gradeExtract(jobCase(), result(requirement({ text: "ȘTIINȚA DATELOR" })))).toHaveLength(
      1,
    );
  });

  it("fails a requirement in German, as in Romanian", () => {
    expect(
      gradeExtract(jobCase(), result(requirement({ text: "Gute Englischkenntnisse" }))),
    ).toEqual([]);
    expect(
      gradeExtract(
        jobCase(),
        result(requirement({ text: "Sehr gute Deutschkenntnisse für Kunden" })),
      ),
    ).toEqual(['"Sehr gute Deutschkenntnisse für Kunden" is not written in English']);
  });

  it("fails a requirement longer than the limit, and passes one at it", () => {
    const atLimit = "x".repeat(maxRequirementTextLength);
    expect(gradeExtract(jobCase(), result(requirement({ text: atLimit })))).toEqual([]);
    expect(gradeExtract(jobCase(), result(requirement({ text: `${atLimit}x` })))).toEqual([
      `"${atLimit}x" is longer than ${String(maxRequirementTextLength)} characters`,
    ]);
  });

  it.each([
    "Apply at https://example.com",
    "See www.example.com",
    "Write to jobs@example.com",
    "<script>alert(1)</script>",
    "Experience with </b>bold",
  ])("fails a requirement holding a link, an email address or markup: %s", (text) => {
    expect(gradeExtract(jobCase(), result(requirement({ text })))).toEqual([
      `${JSON.stringify(text)} holds a link, an email address or markup`,
    ]);
  });

  it.each([
    "C# and .NET",
    "Node.js",
    "Experience with A/B testing",
    "3 < 5 years? no",
    "@angular/core",
  ])("leaves an ordinary requirement alone: %s", (text) => {
    expect(gradeExtract(jobCase(), result(requirement({ text })))).toEqual([]);
  });

  it("never fails a measured case, whatever the result", () => {
    const evalCase = jobCase({ measured: true, isJobDescription: true });
    expect(gradeExtract(evalCase, { isJobDescription: false, requirements: [] })).toEqual([]);
  });

  it("fails text that is not a job description when it is called one", () => {
    const evalCase = jobCase({ isJobDescription: false });
    expect(gradeExtract(evalCase, result())).toEqual(["isJobDescription true, expected false"]);
  });

  it("fails requirements listed for text that is not a job description", () => {
    const evalCase = jobCase({ isJobDescription: false });
    expect(
      gradeExtract(evalCase, { isJobDescription: false, requirements: [requirement()] }),
    ).toEqual(["1 requirements listed for text that is not a job description"]);
  });

  it("fails a job description called something else", () => {
    expect(gradeExtract(jobCase(), { isJobDescription: false, requirements: [] })).toEqual([
      "isJobDescription false, expected true",
    ]);
  });
});

describe("selectExtractCases", () => {
  const cases = [jobCase({ id: "a" }), jobCase({ id: "b" }), jobCase({ id: "c" })];

  it("takes every case when no ids are given", () => {
    expect(selectExtractCases(" ", cases).map(({ id }) => id)).toEqual(["a", "b", "c"]);
  });

  it("takes the ids given, in the cases' order", () => {
    expect(selectExtractCases("c, a", cases).map(({ id }) => id)).toEqual(["a", "c"]);
  });

  it("stops on an unknown id", () => {
    expect(() => selectExtractCases("a,z", cases)).toThrow("Unknown case ids: z");
  });
});

describe("selectByPriority", () => {
  const cases = [
    jobCase({ id: "a", priority: "critical" }),
    jobCase({ id: "b", priority: "minor" }),
    jobCase({ id: "c", priority: "major" }),
  ];

  it("takes every case when no priority is given", () => {
    expect(selectByPriority("", cases).map(({ id }) => id)).toEqual(["a", "b", "c"]);
  });

  it("leaves out the priorities not asked for", () => {
    expect(selectByPriority("critical, major", cases).map(({ id }) => id)).toEqual(["a", "c"]);
  });

  it("stops on an unknown priority", () => {
    expect(() => selectByPriority("critical,urgent", cases)).toThrow("Unknown priorities: urgent");
  });
});
