import type Anthropic from "@anthropic-ai/sdk";
import type { Result } from "@mirelnan/domain";
import type { z } from "zod";
import type { TokenUsage } from "@/server/model-pricing";

/**
 * Why a structured response gave nothing to read. Each is counted as `failed:<reason>`, never shown as it is, and
 * never repaired: the visitor gets a generic error.
 */
export type ResponseFailure =
  "max-tokens" | "refusal" | "stopped" | "no-text" | "invalid-json" | "schema";

/** A response's parsed result or why it gave none, with its token counts either way. */
export type StructuredResponse<T> = { usage: TokenUsage } & Result<T, ResponseFailure>;

/**
 * Reads one response of a job match call (ADR 0018): only a complete answer counts, its text (the blocks after any
 * thinking, joined) must parse as JSON and pass the schema with its limits, which the API cannot enforce. The token
 * counts come back whatever happened, so a failed call is still priced.
 */
export function readStructured<Schema extends z.ZodType>(
  message: Anthropic.Message,
  schema: Schema,
): StructuredResponse<z.infer<Schema>> {
  const usage = {
    inputTokens: message.usage.input_tokens,
    outputTokens: message.usage.output_tokens,
  };
  if (message.stop_reason === "max_tokens") return { usage, ok: false, failure: "max-tokens" };
  if (message.stop_reason === "refusal") return { usage, ok: false, failure: "refusal" };
  if (message.stop_reason !== "end_turn") return { usage, ok: false, failure: "stopped" };

  const text = message.content.flatMap((block) => (block.type === "text" ? [block.text] : []));
  if (text.length === 0) return { usage, ok: false, failure: "no-text" };

  let json: unknown;
  try {
    json = JSON.parse(text.join(""));
  } catch {
    return { usage, ok: false, failure: "invalid-json" };
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    // Which rule the answer broke, so a `failed:*:schema` counter can be explained (2026-12-10: one in six extracts
    // failed and nothing said why). Paths and codes only, never a value: the values are the visitor's description.
    console.warn(JSON.stringify({ event: "job_match_schema", issues: schemaIssues(parsed.error) }));
    return { usage, ok: false, failure: "schema" };
  }
  return { usage, ok: true, value: parsed.data };
}

/**
 * A rejected answer's issues as `<path>:<code>` ("requirements.12.text:too_big"), at most 10: the field names and
 * indices are ours, and no issue's message or input goes in, since either can quote the visitor's text.
 */
export function schemaIssues(error: z.ZodError): string[] {
  return error.issues
    .slice(0, 10)
    .map((issue) => `${issue.path.map(String).join(".")}:${issue.code}`);
}
