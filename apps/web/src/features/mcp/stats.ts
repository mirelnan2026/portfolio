import "server-only";
import {
  type BufferedStatsCounterDeps,
  createBufferedStatsCounter,
} from "@/server/buffered-stats-counter";

/** How a tool call ended: `runCvTool`'s error words, and `unavailable` for a failed read. */
export type McpToolOutcome = "ok" | "not_found" | "invalid_input" | "unknown_tool" | "unavailable";

/** What else the server offers besides the tools: the summary resource and the fit prompt. */
export type McpRead = "resource:summary" | "prompt:assess_fit";

/** Why a request was refused before the server read it: another site's page, or which limit. */
export type McpRefusal = "origin" | "gate" | "global" | "minute" | "day" | "timeout";

/** What the endpoint answered one request, and the client's own name when the request carried it. */
export interface McpExchange {
  status: number;
  client: string | undefined;
}

/**
 * The clients worth telling apart, matched on the name a client gives itself (lower case, in this order: Cursor's
 * name also says VS Code). Only the category is counted, never the name, which the client chooses freely.
 */
const clients: readonly (readonly [category: string, names: readonly string[]])[] = [
  ["claude-code", ["claude-code"]],
  ["claude", ["claude"]],
  ["cursor", ["cursor"]],
  ["vscode", ["visual studio code", "vscode"]],
  ["chatgpt", ["openai", "chatgpt"]],
  ["windsurf", ["windsurf", "codeium"]],
  ["inspector", ["inspector"]],
];

export function clientCategory(name: string): string {
  const lower = name.toLowerCase();
  return clients.find(([, names]) => names.some((part) => lower.includes(part)))?.[0] ?? "other";
}

/**
 * One request the server answered: the answer's class, and the client's category when it named itself. A client of
 * the 2025 revisions names itself only in `initialize`, so for those `client:<category>` counts connections.
 */
export function exchangeFields({ status, client }: McpExchange): Record<string, number> {
  const fields: Record<string, number> = { requests: 1 };
  if (status >= 500) fields["response:5xx"] = 1;
  else if (status >= 400) fields["response:4xx"] = 1;
  if (client !== undefined) fields[`client:${clientCategory(client)}`] = 1;
  return fields;
}

/** What the MCP counters need: the buffered counter's dependencies, without the feature it names itself. */
export type McpStatsDeps = Omit<BufferedStatsCounterDeps, "feature">;

/**
 * The MCP server's counters, in `mcp:stats:<env>:<day>` (ADR 0023's 2026-12-15 counters amendment): for traffic, the
 * requests answered, the clients, each tool call with how it ended and each read of the summary or the prompt; for security, the requests refused by
 * another site's page and by each limit. Numbers and fixed-list values only: never a search's text, a slug a client
 * sent or a client's own name.
 */
export function createMcpStats(deps: McpStatsDeps) {
  const count = createBufferedStatsCounter({ ...deps, feature: "mcp" });
  return {
    recordExchange(exchange: McpExchange): void {
      count(exchangeFields(exchange));
    },
    /** `name` is one of the registered tools: the SDK answers an unknown name itself. */
    recordTool(name: string, outcome: McpToolOutcome): void {
      count({ [`tool:${name}`]: 1, [`result:${outcome}`]: 1 });
    },
    /** A read of the summary or the prompt; the prompt never reads the CV, so it is never unavailable. */
    recordRead(read: McpRead, outcome: "ok" | "unavailable"): void {
      count(outcome === "ok" ? { [read]: 1 } : { [read]: 1, [`unavailable:${read}`]: 1 });
    },
    recordRefusal(refusal: McpRefusal): void {
      count({ [refusal === "origin" ? "refused:origin" : `limited:${refusal}`]: 1 });
    },
  };
}
