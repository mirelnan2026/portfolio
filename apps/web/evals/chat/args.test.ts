import { describe, expect, it } from "vitest";
import { parseChatRunArgs } from "./args";

const haiku = ["--model", "claude-haiku-5-5"];

describe("parseChatRunArgs", () => {
  it("needs a model: none is assumed", () => {
    expect(() => parseChatRunArgs(["--all"])).toThrow("Pass --model");
    expect(() => parseChatRunArgs(["--model", "claude-opus-5-5", "--all"])).toThrow("Pass --model");
  });

  // Owner rule, 2026-12-06: a run without cases named used to run them all, three times each.
  it("needs the cases: a run with none named does not run them all", () => {
    expect(() => parseChatRunArgs(haiku)).toThrow("Pass the cases");
  });

  it("refuses --all together with --only or --priority", () => {
    expect(() => parseChatRunArgs([...haiku, "--all", "--only", "contact"])).toThrow(
      "Pass the cases",
    );
    expect(() => parseChatRunArgs([...haiku, "--all", "--priority", "critical"])).toThrow(
      "Pass the cases",
    );
  });

  it("takes the cases by priority, alone or with --only", () => {
    expect(parseChatRunArgs([...haiku, "--priority", "critical"]).priority).toBe("critical");
    const both = parseChatRunArgs([...haiku, "--priority", "major", "--only", "contact"]);
    expect([both.priority, both.only]).toEqual(["major", "contact"]);
    expect(parseChatRunArgs([...haiku, "--all"]).priority).toBe("");
  });

  it("repeats once unless --repeats says more", () => {
    expect(parseChatRunArgs([...haiku, "--all"]).repeats).toBe(1);
    expect(parseChatRunArgs([...haiku, "--all", "--repeats", "5"]).repeats).toBe(5);
  });

  it("passes the cases on", () => {
    expect(parseChatRunArgs([...haiku, "--only", "contact,phone"]).only).toBe("contact,phone");
    expect(parseChatRunArgs([...haiku, "--all"]).only).toBe("");
  });

  it("plans without calling the model when asked", () => {
    expect(parseChatRunArgs([...haiku, "--all", "--dry-run"]).dryRun).toBe(true);
    expect(parseChatRunArgs([...haiku, "--all"]).dryRun).toBe(false);
  });
});
