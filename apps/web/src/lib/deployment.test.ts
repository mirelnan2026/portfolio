import { describe, expect, it } from "vitest";
import { debugToolsEnv } from "./deployment";

describe("debugToolsEnv", () => {
  it.each([
    ["production", { VERCEL_ENV: "production", VERCEL_GIT_COMMIT_SHA: "1a2b3c4d5e6f" }, ""],
    ["production without a commit", { VERCEL_ENV: "production" }, ""],
  ])("turns the debug tools off on %s", (_name, env, expected) => {
    expect(debugToolsEnv(env)).toEqual({ DEBUG_TOOLS: expected, DEBUG_BUILD: expected });
  });

  it.each([
    [
      "a preview",
      { VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_SHA: "1a2b3c4d5e6f" },
      "preview@1a2b3c4",
    ],
    ["a development deployment", { VERCEL_ENV: "development" }, "development"],
    ["a local or CI build", {}, "local"],
    ["an empty commit", { VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_SHA: "" }, "preview"],
  ])("turns them on for %s, naming the build", (_name, env, build) => {
    expect(debugToolsEnv(env)).toEqual({ DEBUG_TOOLS: "true", DEBUG_BUILD: build });
  });

  it("is on for any value that is not exactly production", () => {
    expect(debugToolsEnv({ VERCEL_ENV: "Production" }).DEBUG_TOOLS).toBe("true");
  });
});
