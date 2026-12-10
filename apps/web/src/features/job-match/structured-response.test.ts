import type Anthropic from "@anthropic-ai/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { readStructured, schemaIssues } from "./structured-response";

function response(text: string): Anthropic.Message {
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: "claude-haiku-5-5",
    content: [{ type: "text", text, citations: null }],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 5 },
  } as Anthropic.Message;
}

describe("readStructured", () => {
  it("returns what the schema parsed, not the raw JSON: its transforms and defaults apply", () => {
    const schema = z.strictObject({ name: z.string().trim(), level: z.int().default(1) });
    expect(readStructured(response(JSON.stringify({ name: "  React " })), schema)).toEqual({
      usage: { inputTokens: 10, outputTokens: 5 },
      ok: true,
      value: { name: "React", level: 1 },
    });
  });
});

describe("a rejected answer", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const schema = z.strictObject({
    requirements: z.array(z.strictObject({ text: z.string().max(10) })).max(2),
  });

  it("is a schema failure, and the warning names the rule broken but never the text", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const secret = "Senior engineer at Secret Corp";
    const read = readStructured(
      response(JSON.stringify({ requirements: [{ text: "React" }, { text: secret }] })),
      schema,
    );
    expect(read).toMatchObject({ ok: false, failure: "schema" });
    expect(warn).toHaveBeenCalledOnce();
    const line = String(warn.mock.calls[0]?.[0]);
    expect(JSON.parse(line)).toEqual({
      event: "job_match_schema",
      issues: ["requirements.1.text:too_big"],
    });
    expect(line).not.toContain("Secret");
  });

  it("lists at most 10 issues", () => {
    const parsed = z.array(z.string()).safeParse(Array.from({ length: 12 }, () => 1));
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(schemaIssues(parsed.error)).toHaveLength(10);
  });

  it("does not warn when the answer passes", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    readStructured(response(JSON.stringify({ requirements: [] })), schema);
    expect(warn).not.toHaveBeenCalled();
  });
});
