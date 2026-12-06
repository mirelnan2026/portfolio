import { describe, expect, it } from "vitest";
import { parseRunArgs } from "./args";

const haiku = ["--model", "claude-haiku-5-5"];

describe("parseRunArgs", () => {
  it("needs a model for a paid run: none is assumed", () => {
    expect(() => parseRunArgs([])).toThrow("Pass --model");
    expect(() => parseRunArgs(["--model", "claude-opus-5-5"])).toThrow("Pass --model");
  });

  it("repeats a full run three times and a targeted one twice", () => {
    expect(parseRunArgs(haiku).repeats).toBe(3);
    expect(parseRunArgs([...haiku, "--only", "sections-en"]).repeats).toBe(2);
    // A run of the critical cases repeated three times, 2026-12-06: a priority is a targeted run too.
    expect(parseRunArgs([...haiku, "--priority", "critical"]).repeats).toBe(2);
  });

  it("takes the repeats given, a whole number from 1", () => {
    expect(parseRunArgs([...haiku, "--repeats", "5"]).repeats).toBe(5);
    expect(() => parseRunArgs([...haiku, "--repeats", "0"])).toThrow("--repeats");
    expect(() => parseRunArgs([...haiku, "--repeats", "1.5"])).toThrow("--repeats");
  });

  it("runs Sonnet only on the cases named (ADR 0018)", () => {
    expect(() => parseRunArgs(["--model", "claude-sonnet-5-5"])).toThrow(
      "Sonnet runs only with --only",
    );
    expect(parseRunArgs(["--model", "claude-sonnet-5-5", "--only", "fake-json"])).toMatchObject({
      model: "claude-sonnet-5-5",
      repeats: 2,
      only: "fake-json",
    });
  });

  it("passes the priorities on", () => {
    expect(parseRunArgs([...haiku, "--priority", "critical,major"]).priority).toBe(
      "critical,major",
    );
  });

  it("regrades a saved file with no model and no paid call", () => {
    expect(parseRunArgs(["--regrade", "results/run.jsonl"])).toMatchObject({
      regrade: "results/run.jsonl",
    });
  });

  it("stops on an option without its value", () => {
    expect(() => parseRunArgs([...haiku, "--only"])).toThrow("--only needs a value");
    expect(() => parseRunArgs(["--model", "--only", "x"])).toThrow("--model needs a value");
  });
});
