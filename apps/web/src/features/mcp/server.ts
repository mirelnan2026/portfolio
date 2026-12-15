import {
  cvToolDefinitions,
  cvToolInputSchemas,
  cvToolNames,
  runCvTool,
  type CvRepositories,
  type ToolResult,
} from "@mirelnan/ai";
import { toYearMonth } from "@mirelnan/domain";
import { type CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { siteUrl } from "@/lib/site";
import type { McpToolOutcome } from "./stats";

export interface McpServerDeps {
  /** The ports the tools may read; `products` is not one of them, so product text never leaves through MCP. */
  repos: CvRepositories;
  /** The clock, injected: a skill's tenure is counted up to the current month. */
  now: () => Date;
  /** Error monitoring (ADR 0014), injected: the server does not know Sentry. Gets the error alone. */
  reportError: (error: unknown) => void;
  /** Counts a tool call and how it ended (the counters, injected); never its input. */
  recordTool: (name: string, outcome: McpToolOutcome) => void;
}

/** How the server names itself to a client in the handshake. */
export const mcpServerInfo = { name: "mirelnan-cv", version: "1.0.0" };

/** Read by the client's model before it picks a tool: the same grounding rule as the chat's. */
const instructions = [
  `Read-only tools over the public CV of Mirel Nan, as published on ${siteUrl}.`,
  "Answer questions about Mirel only from what the tools return. When the tools do not show something, say it is not in the CV; never fill a gap from general knowledge.",
  "Every tool returns JSON.",
].join(" ");

/** Every tool only reads the CV, gives the same answer to the same input and reaches nothing outside it. */
const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

/** The description each tool has in the chat, word for word: one text for both clients of the tools. */
const descriptions = new Map(cvToolDefinitions.map(({ name, description }) => [name, description]));

/**
 * Builds the MCP server over the CV tools: the chat's eight tools, with its descriptions and input schemas, run through
 * `runCvTool`. One server per request (stateless Streamable HTTP, ADR 0023), so it holds nothing between requests.
 * It never calls a model.
 */
export function createMcpServer(deps: McpServerDeps): McpServer {
  const server = new McpServer(mcpServerInfo, { instructions });
  for (const name of cvToolNames) {
    const description = descriptions.get(name);
    if (description === undefined) throw new Error(`The CV tool ${name} has no description`);
    server.registerTool(
      name,
      { description, inputSchema: cvToolInputSchemas[name], annotations: readOnly },
      // The SDK has already checked the input against the same schema; `runCvTool` checks it again, as for the chat.
      (input: unknown) => callTool(name, input, deps),
    );
  }
  return server;
}

async function callTool(
  name: string,
  input: unknown,
  deps: McpServerDeps,
): Promise<CallToolResult> {
  let result: ToolResult;
  try {
    result = await runCvTool(name, input, deps.repos, toYearMonth(deps.now()));
  } catch (error) {
    // A failed read (the database, most likely). The SDK would send the error's message to the client, so the
    // client gets a fixed word and Sentry gets the error.
    deps.reportError(error);
    deps.recordTool(name, "unavailable");
    return failure("unavailable");
  }
  deps.recordTool(name, result.ok ? "ok" : result.error);
  return result.ok
    ? { content: [{ type: "text", text: JSON.stringify(result.data) }] }
    : failure(result.error);
}

/** A tool error the client's model can read and act on: a fixed word, never a message from inside. */
function failure(error: string): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify({ error }) }], isError: true };
}
