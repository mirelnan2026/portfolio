import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { clientCategory, createMcpStats, exchangeFields } = await import("./stats");

describe("clientCategory", () => {
  it.each([
    ["claude-code", "claude-code"],
    ["Claude Code", "claude"],
    ["claude-ai", "claude"],
    ["Claude Desktop", "claude"],
    ["cursor-vscode", "cursor"],
    ["Visual Studio Code", "vscode"],
    ["vscode-copilot", "vscode"],
    ["openai-mcp", "chatgpt"],
    ["windsurf-client", "windsurf"],
    ["mcp-inspector", "inspector"],
    ["my-own-script", "other"],
    ["", "other"],
  ])("%j is counted as %s", (name, category) => {
    expect(clientCategory(name)).toBe(category);
  });

  it("never counts a name a client made up: anything unknown is other", () => {
    expect(clientCategory("<script>alert(1)</script>")).toBe("other");
    expect(clientCategory("x".repeat(10_000))).toBe("other");
  });
});

describe("exchangeFields", () => {
  it("counts an answered request with its client's category", () => {
    expect(exchangeFields({ status: 200, client: "claude-code" })).toEqual({
      requests: 1,
      "client:claude-code": 1,
    });
  });

  it("counts a client that gave an empty name as other: it still connected", () => {
    expect(exchangeFields({ status: 200, client: "" })).toEqual({ requests: 1, "client:other": 1 });
  });

  it("counts no client when the request did not name one (every request after a 2025 handshake)", () => {
    expect(exchangeFields({ status: 202, client: undefined })).toEqual({ requests: 1 });
  });

  it.each([
    [400, { requests: 1, "response:4xx": 1 }],
    [405, { requests: 1, "response:4xx": 1 }],
    [413, { requests: 1, "response:4xx": 1 }],
    [499, { requests: 1, "response:4xx": 1 }],
    [500, { requests: 1, "response:5xx": 1 }],
    [399, { requests: 1 }],
  ])("counts a %i by its class", (status, fields) => {
    expect(exchangeFields({ status, client: undefined })).toEqual(fields);
  });
});

describe("createMcpStats", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-15T10:00:00.000Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("writes every kind of count to the MCP hash, refusals by name, all at once", async () => {
    const writes: { key: string; fields: Record<string, number> }[] = [];
    const stats = createMcpStats({
      store: {
        increment(key, fields) {
          writes.push({ key, fields: { ...fields } });
          return Promise.resolve();
        },
      },
      environment: "preview",
      now: () => new Date(),
      waitUntil: () => undefined,
      reportError: () => undefined,
      windowMs: 20_000,
      maxWritesPerDay: 120,
    });
    stats.recordRefusal("origin");
    stats.recordRefusal("gate");
    stats.recordRefusal("global");
    stats.recordRefusal("timeout");
    stats.recordTool("search_cv", "ok");
    stats.recordTool("get_experience", "not_found");
    stats.recordRead("resource:summary", "ok");
    stats.recordRead("resource:summary", "unavailable");
    stats.recordRead("prompt:assess_fit", "ok");
    stats.recordExchange({ status: 200, client: "claude-ai" });
    await vi.advanceTimersByTimeAsync(0);
    expect(writes).toEqual([
      {
        key: "mcp:stats:preview:2026-12-15",
        fields: {
          "refused:origin": 1,
          "limited:gate": 1,
          "limited:global": 1,
          "limited:timeout": 1,
          "tool:search_cv": 1,
          "tool:get_experience": 1,
          "result:ok": 1,
          "result:not_found": 1,
          "resource:summary": 2,
          "unavailable:resource:summary": 1,
          "prompt:assess_fit": 1,
          requests: 1,
          "client:claude": 1,
        },
      },
    ]);
  });
});
