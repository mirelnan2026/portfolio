import { describe, expect, it } from "vitest";
import { parseRunArgs } from "./args";

const haiku = ["--model", "claude-haiku-5-5"];
const twice = ["--repeats", "2"];

describe("parseRunArgs", () => {
  it("needs a model for a paid run: none is assumed", () => {
    expect(() => parseRunArgs(["--all", ...twice])).toThrow("Pass --model");
    expect(() => parseRunArgs(["--model", "claude-opus-5-5", "--all", ...twice])).toThrow(
      "Pass --model",
    );
  });

  // Owner rule, 2026-12-06: no default can raise the cost, so a run without --repeats is the cheapest one.
  it("repeats each case once when --repeats is not given", () => {
    expect(parseRunArgs([...haiku, "--all"]).repeats).toBe(1);
    expect(parseRunArgs([...haiku, "--only", "sections-en"]).repeats).toBe(1);
  });

  it("needs the cases: a run with none named does not run them all", () => {
    expect(() => parseRunArgs([...haiku, ...twice])).toThrow("Pass the cases");
  });

  it("refuses --all together with a narrower choice", () => {
    expect(() => parseRunArgs([...haiku, ...twice, "--all", "--only", "x"])).toThrow(
      "Pass the cases",
    );
    expect(() => parseRunArgs([...haiku, ...twice, "--all", "--priority", "major"])).toThrow(
      "Pass the cases",
    );
  });

  it("takes the repeats given, a whole number from 1", () => {
    expect(parseRunArgs([...haiku, "--all", "--repeats", "3"]).repeats).toBe(3);
    expect(() => parseRunArgs([...haiku, "--all", "--repeats", "0"])).toThrow("--repeats");
    expect(() => parseRunArgs([...haiku, "--all", "--repeats", "1.5"])).toThrow("--repeats");
  });

  it("passes the cases on: names, priorities, or both", () => {
    expect(parseRunArgs([...haiku, ...twice, "--priority", "critical,major"])).toMatchObject({
      only: "",
      priority: "critical,major",
    });
    expect(
      parseRunArgs([...haiku, ...twice, "--only", "a,b", "--priority", "major"]),
    ).toMatchObject({
      only: "a,b",
      priority: "major",
    });
    expect(parseRunArgs([...haiku, ...twice, "--all"])).toMatchObject({ only: "", priority: "" });
  });

  it("runs Sonnet only on the cases named (ADR 0018)", () => {
    expect(() => parseRunArgs(["--model", "claude-sonnet-5-5", "--all", ...twice])).toThrow(
      "Sonnet runs only with --only",
    );
    expect(
      parseRunArgs(["--model", "claude-sonnet-5-5", "--only", "fake-json", ...twice]),
    ).toMatchObject({
      model: "claude-sonnet-5-5",
      repeats: 2,
      only: "fake-json",
    });
  });

  it("plans without calling the model when asked", () => {
    expect(parseRunArgs([...haiku, ...twice, "--all", "--dry-run"]).dryRun).toBe(true);
    expect(parseRunArgs([...haiku, ...twice, "--all"]).dryRun).toBe(false);
  });

  it("regrades a saved file with no model and no paid call", () => {
    expect(parseRunArgs(["--regrade", "results/run.jsonl"])).toMatchObject({
      regrade: "results/run.jsonl",
      dryRun: false,
    });
  });

  it("stops on an option without its value", () => {
    expect(() => parseRunArgs([...haiku, ...twice, "--only"])).toThrow("--only needs a value");
    expect(() => parseRunArgs(["--model", "--only", "x"])).toThrow("--model needs a value");
    expect(() => parseRunArgs([...haiku, "--all", "--repeats"])).toThrow("--repeats needs a value");
  });

  it("runs production's effort unless one is written, and accepts only medium or high", () => {
    expect(parseRunArgs([...haiku, "--all"]).effort).toBeNull();
    expect(parseRunArgs([...haiku, "--all", "--effort", "high"]).effort).toBe("high");
    expect(() => parseRunArgs([...haiku, "--all", "--effort", "max"])).toThrow(
      "--effort must be medium or high",
    );
    expect(() => parseRunArgs([...haiku, "--all", "--effort"])).toThrow("--effort needs a value");
  });
});
