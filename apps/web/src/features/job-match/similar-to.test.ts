import { describe, expect, it } from "vitest";
import { similarToText } from "./similar-to";

describe("similarToText", () => {
  it.each([
    [[], null],
    [["Vue.js"], "similar to Vue.js"],
    [["Vue.js", "Svelte"], "similar to Vue.js and Svelte"],
    [["Vue.js", "Svelte", "Ember.js"], "similar to Vue.js, Svelte and Ember.js"],
  ])("reads %j as %j", (similarTo, text) => {
    expect(similarToText(similarTo)).toBe(text);
  });
});
