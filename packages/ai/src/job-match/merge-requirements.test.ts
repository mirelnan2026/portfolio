import { describe, expect, it } from "vitest";
import { mergeRequirements } from "./merge-requirements";
import type { ExtractedRequirement } from "./schemas";

const requirement = (overrides: Partial<ExtractedRequirement> = {}): ExtractedRequirement => ({
  text: "React",
  kind: "technology",
  importance: "required",
  minMonths: null,
  checkable: true,
  ...overrides,
});

describe("mergeRequirements", () => {
  it("keeps distinct requirements in the description's order", () => {
    const list = [
      requirement({ text: "TypeScript" }),
      requirement(),
      requirement({ text: "CI/CD" }),
    ];
    expect(mergeRequirements(list)).toEqual(list);
  });

  it.each([
    ["the same text", "React"],
    ["another case", "react"],
    ["spaces around it", "  React "],
  ])("merges a repeat written with %s", (_name, text) => {
    expect(mergeRequirements([requirement(), requirement({ text })])).toEqual([requirement()]);
  });

  it("merges a repeat whose words are spaced differently, keeping the first text with single spaces", () => {
    const merged = mergeRequirements([
      requirement({ text: "Unit  testing" }),
      requirement({ text: "unit testing" }),
    ]);
    expect(merged).toEqual([requirement({ text: "Unit testing" })]);
  });

  it("keeps the first one's place when the repeat comes later", () => {
    const merged = mergeRequirements([
      requirement(),
      requirement({ text: "Node.js" }),
      requirement({ text: "REACT" }),
    ]);
    expect(merged.map(({ text }) => text)).toEqual(["React", "Node.js"]);
  });

  it.each([
    ["nice to have, then required", "nice-to-have", "required"],
    ["required, then nice to have", "required", "nice-to-have"],
  ] as const)("keeps the stricter label: %s", (_name, first, second) => {
    const merged = mergeRequirements([
      requirement({ importance: first }),
      requirement({ importance: second }),
    ]);
    expect(merged).toEqual([requirement({ importance: "required" })]);
  });

  it("stays nice to have when both are", () => {
    const optional = requirement({ importance: "nice-to-have" });
    expect(mergeRequirements([optional, optional])).toEqual([optional]);
  });

  it.each([
    ["the larger of two", 24, 36, 36],
    ["the larger when it comes first", 36, 24, 36],
    ["the only one, second", null, 24, 24],
    ["the only one, first", 24, null, 24],
    ["none", null, null, null],
  ])("keeps %s durations", (_name, first, second, expected) => {
    const merged = mergeRequirements([
      requirement({ minMonths: first }),
      requirement({ minMonths: second }),
    ]);
    expect(merged).toEqual([requirement({ minMonths: expected })]);
  });

  it("keeps the first one's kind and checkability", () => {
    const merged = mergeRequirements([
      requirement({ text: "English", kind: "other", checkable: true }),
      requirement({ text: "english", kind: "logistics", checkable: false }),
    ]);
    expect(merged).toEqual([requirement({ text: "English", kind: "other", checkable: true })]);
  });

  it("merges three of the same into one", () => {
    const merged = mergeRequirements([
      requirement({ importance: "nice-to-have", minMonths: 12 }),
      requirement({ text: "react", minMonths: null }),
      requirement({ text: "React ", importance: "nice-to-have", minMonths: 36 }),
    ]);
    expect(merged).toEqual([requirement({ importance: "required", minMonths: 36 })]);
  });

  it("does not merge a requirement into a longer one that contains it", () => {
    const list = [requirement(), requirement({ text: "React Native" })];
    expect(mergeRequirements(list)).toEqual(list);
  });

  it("returns an empty list for none", () => {
    expect(mergeRequirements([])).toEqual([]);
  });

  it("does not change the list it was given", () => {
    const list = [requirement({ text: " React" }), requirement({ importance: "nice-to-have" })];
    const copy = structuredClone(list);
    mergeRequirements(list);
    expect(list).toEqual(copy);
  });
});
