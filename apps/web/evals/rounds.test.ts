import { describe, expect, it } from "vitest";
import { rounds } from "./rounds";

const order = (cases: readonly string[], repeats: number) =>
  rounds(cases, repeats).map(({ evalCase, run }) => `${evalCase}#${String(run)}`);

describe("rounds", () => {
  it("asks every case once before any case again", () => {
    expect(order(["a", "b", "c"], 2)).toEqual(["a#1", "b#1", "c#1", "a#2", "b#2", "c#2"]);
  });

  it("keeps the cases' order within each round, so critical cases still go first", () => {
    expect(order(["critical", "minor"], 3)).toEqual([
      "critical#1",
      "minor#1",
      "critical#2",
      "minor#2",
      "critical#3",
      "minor#3",
    ]);
  });

  it.each([
    ["one repeat", ["a", "b"], 1, ["a#1", "b#1"]],
    ["no repeats", ["a"], 0, []],
    ["no cases", [], 3, []],
  ])("handles %s", (_name, cases, repeats, expected) => {
    expect(order(cases, repeats)).toEqual(expected);
  });
});
