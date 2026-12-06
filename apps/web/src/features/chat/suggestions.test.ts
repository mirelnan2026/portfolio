import { describe, expect, it } from "vitest";
import { evalCases } from "../../../evals/chat/cases";
import { canAsk } from "./client";
import { chatSuggestions } from "./suggestions";

describe("chatSuggestions", () => {
  it("offers a few questions, so the list fits above the field on a phone", () => {
    expect(chatSuggestions.length).toBeGreaterThan(0);
    expect(chatSuggestions.length).toBeLessThanOrEqual(3);
  });

  // A visitor who presses a suggestion gets an answer whose quality we measure: each one is an evaluation case,
  // word for word. A new suggestion needs its case first.
  it.each(chatSuggestions)("is an evaluation case word for word: %s", (suggestion) => {
    expect(evalCases.map((item) => item.question)).toContain(suggestion);
  });

  it.each(chatSuggestions)("is a question the route accepts: %s", (suggestion) => {
    expect(canAsk(suggestion)).toBe(true);
  });

  it("has no repeats", () => {
    expect(new Set(chatSuggestions).size).toBe(chatSuggestions.length);
  });
});
