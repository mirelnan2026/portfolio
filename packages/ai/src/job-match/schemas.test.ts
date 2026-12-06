import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  extractResultSchema,
  jobMatchLimits,
  matchResultSchema,
  requirementKinds,
} from "./schemas";

const requirement = (overrides: Record<string, unknown> = {}) => ({
  text: "5+ years of React",
  kind: "technology",
  importance: "required",
  minMonths: 60,
  checkable: true,
  ...overrides,
});

const match = (overrides: Record<string, unknown> = {}) => ({
  requirementId: "r1",
  match: "strong",
  evidenceIds: ["skill:react"],
  note: "Used in every frontend role.",
  ...overrides,
});

const extract = (requirements: unknown[], isJobDescription = true) =>
  extractResultSchema.safeParse({ isJobDescription, requirements });

describe("jobMatchLimits", () => {
  it("pins the limits, so changing one is a visible, deliberate decision", () => {
    expect(jobMatchLimits).toEqual({
      maxRequirements: 40,
      maxRequirementLength: 160,
      maxMonthsAsked: 600,
      maxEvidencePerRequirement: 5,
      maxNoteLength: 240,
    });
  });
});

describe("requirementKinds", () => {
  it("pins the kinds: a new one changes the schema, the counters and the cases together", () => {
    expect(requirementKinds).toEqual([
      "technology",
      "practice",
      "domain",
      "leadership",
      "language",
      "education",
      "logistics",
      "other",
    ]);
  });
});

describe("extractResultSchema", () => {
  it.each([
    ["a language", "Fluent English", "language"],
    ["a degree", "A bachelor's degree in computer science", "education"],
  ])("accepts %s as its own kind", (_name, text, kind) => {
    expect(extract([requirement({ text, kind, minMonths: null })]).success).toBe(true);
  });

  it.each([
    ["a requirement with a duration", [requirement()]],
    [
      "a requirement without one",
      [requirement({ text: "CI/CD", kind: "practice", minMonths: null })],
    ],
    ["a duration in months", [requirement({ text: "Customer service", minMonths: 6 })]],
    [
      "one that a CV cannot show",
      [
        requirement({
          text: "Driving licence",
          kind: "logistics",
          minMonths: null,
          checkable: false,
        }),
      ],
    ],
    ["no requirement", []],
    [
      "exactly the most requirements",
      Array.from({ length: jobMatchLimits.maxRequirements }, () => requirement()),
    ],
    [
      "a text at its exact limit",
      [requirement({ text: "a".repeat(jobMatchLimits.maxRequirementLength) })],
    ],
    ["the longest duration", [requirement({ minMonths: jobMatchLimits.maxMonthsAsked })]],
  ])("accepts %s", (_name, requirements) => {
    expect(extract(requirements).success).toBe(true);
  });

  it("accepts a text that is not a job description", () => {
    expect(extract([], false).success).toBe(true);
  });

  it.each([
    [
      "one requirement too many",
      Array.from({ length: jobMatchLimits.maxRequirements + 1 }, () => requirement()),
    ],
    [
      "a text one character too long",
      [requirement({ text: "a".repeat(jobMatchLimits.maxRequirementLength + 1) })],
    ],
    ["an empty text", [requirement({ text: "" })]],
    ["a text of spaces only", [requirement({ text: "   " })]],
    ["a kind outside the list", [requirement({ kind: "soft-skill" })]],
    ["a third tier of importance", [requirement({ importance: "must-have" })]],
    ["zero months", [requirement({ minMonths: 0 })]],
    ["a fraction of a month", [requirement({ minMonths: 2.5 })]],
    ["more months than the bound", [requirement({ minMonths: jobMatchLimits.maxMonthsAsked + 1 })]],
    ["years where months are asked", [requirement({ minYears: 5, minMonths: undefined })]],
    ["a missing field", [requirement({ checkable: undefined })]],
    ["a field of its own", [requirement({ score: 9 })]],
  ])("rejects %s", (_name, requirements) => {
    expect(extract(requirements).success).toBe(false);
  });

  it("rejects a field of its own at the top", () => {
    const result = extractResultSchema.safeParse({
      isJobDescription: true,
      requirements: [],
      summary: "Great fit",
    });
    expect(result.success).toBe(false);
  });

  it("trims a requirement's text before measuring it", () => {
    const text = ` ${"a".repeat(jobMatchLimits.maxRequirementLength)} `;
    const result = extract([requirement({ text })]);
    expect(result.success && result.data.requirements[0]?.text).toBe(text.trim());
  });
});

describe("matchResultSchema", () => {
  it.each([
    ["a strong match", [match()]],
    ["a missing one with no evidence", [match({ match: "missing", evidenceIds: [], note: "" })]],
    ["no match", []],
    [
      "the most evidence",
      [
        match({
          evidenceIds: Array.from(
            { length: jobMatchLimits.maxEvidencePerRequirement },
            (_, index) => `skill:s${String(index)}`,
          ),
        }),
      ],
    ],
    ["a note at its exact limit", [match({ note: "a".repeat(jobMatchLimits.maxNoteLength) })]],
  ])("accepts %s", (_name, matches) => {
    expect(matchResultSchema.safeParse({ matches }).success).toBe(true);
  });

  it.each([
    [
      "one match too many",
      Array.from({ length: jobMatchLimits.maxRequirements + 1 }, () => match()),
    ],
    [
      "one piece of evidence too many",
      [
        match({
          evidenceIds: Array.from(
            { length: jobMatchLimits.maxEvidencePerRequirement + 1 },
            () => "skill:react",
          ),
        }),
      ],
    ],
    ["an empty evidence id", [match({ evidenceIds: [""] })]],
    [
      "a note one character too long",
      [match({ note: "a".repeat(jobMatchLimits.maxNoteLength + 1) })],
    ],
    ["a level outside the list", [match({ match: "excellent" })]],
    ["no requirement id", [match({ requirementId: "" })]],
    ["a score of its own", [match({ score: 0.9 })]],
  ])("rejects %s", (_name, matches) => {
    expect(matchResultSchema.safeParse({ matches }).success).toBe(false);
  });

  it("rejects a summary next to the matches: the page writes it", () => {
    expect(
      matchResultSchema.safeParse({ matches: [], summary: "A strong candidate." }).success,
    ).toBe(false);
  });
});

/** Every object in a JSON Schema, nested ones included. */
function objectsIn(schema: unknown): Record<string, unknown>[] {
  if (typeof schema !== "object" || schema === null) return [];
  const node = schema as Record<string, unknown>;
  const nested = Object.values(node).flatMap((value) =>
    Array.isArray(value) ? value.flatMap(objectsIn) : objectsIn(value),
  );
  return node.type === "object" ? [node, ...nested] : nested;
}

describe("as structured output", () => {
  it.each([
    ["extract", extractResultSchema],
    ["match", matchResultSchema],
  ])(
    "the %s schema converts to JSON Schema with closed objects and every field required",
    (_name, schema) => {
      const objects = objectsIn(z.toJSONSchema(schema));
      expect(objects.length).toBeGreaterThan(1);
      for (const object of objects) {
        expect(object.additionalProperties).toBe(false);
        expect(object.required).toEqual(Object.keys(object.properties as object));
      }
    },
  );
});
