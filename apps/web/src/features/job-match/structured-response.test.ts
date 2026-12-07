import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { readStructured } from "./structured-response";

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
