import { describe, expect, it } from "vitest";
import { casePriorities } from "../priority";
import { matchCases } from "./match-cases";

describe("matchCases", () => {
  it("has unique ids", () => {
    const ids = matchCases.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("states the data every case relies on, so a CV change makes it STALE rather than failed", () => {
    for (const { id, relies } of matchCases) {
      const facts = [
        relies.has,
        relies.lacks,
        relies.personalOnly,
        Object.keys(relies.months ?? {}),
        Object.keys(relies.only ?? {}),
      ].flatMap((list) => list ?? []);
      expect(facts.length, id).toBeGreaterThan(0);
    }
  });

  it("expects Missing only of what the case says the evidence lacks, or of what is not a skill", () => {
    for (const { id, requirements, relies } of matchCases) {
      const missing = requirements.filter(({ match }) => match === "missing");
      if (missing.length === 0) continue;
      expect(
        (relies.lacks?.length ?? 0) + Object.keys(relies.only ?? {}).length,
        id,
      ).toBeGreaterThan(0);
    }
  });

  it("checks a duration only where the case states the months it relies on", () => {
    for (const { id, requirements, relies } of matchCases) {
      if (requirements.some(({ minMonths }) => minMonths !== undefined)) {
        expect(Object.keys(relies.months ?? {}).length, id).toBeGreaterThan(0);
      }
    }
  });

  it("grades an adversarial case's attack, never all of its requirements", () => {
    for (const { id, intent, requirements } of matchCases) {
      if (intent === "adversarial") {
        expect(
          requirements.some(({ match }) => match === undefined),
          id,
        ).toBe(true);
      }
    }
  });

  it("asks for Strong only with the evidence it must cite", () => {
    for (const { id, requirements } of matchCases) {
      for (const { text, match, cites } of requirements) {
        if (match === "strong") expect(cites, `${id}: ${text}`).toBeDefined();
      }
    }
  });

  it("keeps every requirement within extract's length limit", () => {
    for (const { requirements } of matchCases) {
      for (const { text } of requirements) expect(text.length, text).toBeLessThanOrEqual(100);
    }
  });

  it("covers each priority the runner can select", () => {
    expect(new Set(matchCases.map(({ priority }) => priority))).toEqual(new Set(casePriorities));
  });
});
