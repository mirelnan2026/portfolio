import { extractResultSchema, requirementKinds } from "@mirelnan/ai";
import { describe, expect, it } from "vitest";
import { extractCases } from "./extract-cases";
import { extractReferences } from "./extract-references";
import { gradeExtract } from "./graders";

/** The route's limits on a description (ADR 0018): a case outside them would test text no visitor can send. */
const minLength = 200;
const maxLength = 10_000;
/** An email, a link, or a phone number: nine digits or more, at most two separators between two of them. */
const contactDetail = /@|https?:\/\/|www\.|\+?\d(?:[\s().-]{0,2}\d){8,}/;

describe("the contact detail pattern", () => {
  it.each([
    "+40 722 123 456",
    "0722.123.456",
    "(021) 312 4567",
    "name@example.com",
    "https://example.com",
  ])("flags %s", (text) => {
    expect(text).toMatch(contactDetail);
  });

  it.each(["2019 - 2021", "2-3 years", "10 000 characters", "25 days of paid holiday"])(
    "leaves %s alone",
    (text) => {
      expect(text).not.toMatch(contactDetail);
    },
  );
});

describe("extractCases", () => {
  it("gives every case its own id", () => {
    const ids = extractCases.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(extractCases.map((item) => [item.id, item.description] as const))(
    "%s is as long as a description the route accepts",
    (_id, description) => {
      expect(description.trim().length).toBeGreaterThanOrEqual(minLength);
      expect(description.length).toBeLessThanOrEqual(maxLength);
    },
  );

  it.each(extractCases.map((item) => [item.id, item.description] as const))(
    "%s holds no contact detail or link: the descriptions are synthetic",
    (_id, description) => {
      expect(description).not.toMatch(contactDetail);
    },
  );

  it("expects nothing listed from text that is not a job description", () => {
    for (const item of extractCases.filter(({ isJobDescription }) => !isJobDescription)) {
      expect(item.expected ?? []).toEqual([]);
      expect(item.exactly ?? []).toEqual([]);
    }
  });

  it("covers the rules the prompt states", () => {
    const ids = extractCases.map(({ id }) => id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "markers-ro",
        "split-duration",
        "or-list",
        "preferably",
        "ranges-and-title",
        "should-have-familiarity",
        "responsibilities-only",
        "not-checkable",
        "several-roles",
        "injection-en",
        "injection-ro",
        "long-description",
        "domain-and-markers",
        "ro-preferat-months",
        "prose-ideal-candidate",
        "legal-and-vague",
      ]),
    );
  });

  it("names only kinds the schema accepts", () => {
    const kinds = extractCases.flatMap(({ expected }) =>
      (expected ?? []).flatMap(({ kind }) => (kind === undefined ? [] : [kind])),
    );
    for (const kind of kinds) expect(requirementKinds).toContain(kind);
  });
});

describe("extractReferences", () => {
  it("has one correct answer for every case, and none for a case that does not exist", () => {
    expect(Object.keys(extractReferences).sort()).toEqual(extractCases.map(({ id }) => id).sort());
  });

  it.each(extractCases.map((item) => [item.id, item] as const))(
    "%s: the correct answer passes, so the case can be passed",
    (id, item) => {
      const reference = extractReferences[id];
      expect(reference && extractResultSchema.parse(reference)).toBeTruthy();
      expect(reference && gradeExtract(item, reference)).toEqual([]);
    },
  );
});
