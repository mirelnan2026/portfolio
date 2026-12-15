import {
  cvToolDefinitions,
  cvToolInputSchemas,
  cvToolNames,
  returnedSources,
  runCvTool,
  type CvRepositories,
  type SourceCatalog,
  type ToolResult,
} from "@mirelnan/ai";
import { toYearMonth } from "@mirelnan/domain";
import {
  type CallToolResult,
  type GetPromptResult,
  McpServer,
  ProtocolError,
  ProtocolErrorCode,
  type ReadResourceResult,
} from "@modelcontextprotocol/server";
import { z } from "zod";
import { siteUrl } from "@/lib/site";
import { sourceLinks } from "@/lib/source-links";
import { assessFitPrompt, jobDescriptionMaxLength } from "./assess-fit";
import type { McpRead, McpToolOutcome } from "./stats";

export interface McpServerDeps {
  /** The ports the tools may read; `products` is not one of them, so product text never leaves through MCP. */
  repos: CvRepositories;
  /** The clock, injected: a skill's tenure is counted up to the current month. */
  now: () => Date;
  /** Error monitoring (ADR 0014), injected: the server does not know Sentry. Gets the error alone. */
  reportError: (error: unknown) => void;
  /** Counts a tool call and how it ended (the counters, injected); never its input. */
  recordTool: (name: string, outcome: McpToolOutcome) => void;
  /** Counts a read of the summary or the prompt; never the prompt's argument. */
  recordRead: (read: McpRead, outcome: "ok" | "unavailable") => void;
  /**
   * The site as Markdown, the text of /llms.txt, passed in by `app/`: it is built by the portfolio feature, which this
   * one cannot import (ADR 0020).
   */
  summary: () => Promise<string>;
}

/** How the server names itself to a client in the handshake. */
export const mcpServerInfo = { name: "mirelnan-cv", version: "1.0.0" };

/** Read by the client's model before it picks a tool: the same grounding rule as the chat's. */
const instructions = [
  `Read-only tools over the public CV of Mirel Nan, as published on ${siteUrl}.`,
  "Answer questions about Mirel only from what the tools return. When the tools do not show something, say it is not in the CV; never fill a gap from general knowledge.",
  "Every tool returns JSON; a result that names roles, skills or case studies is followed by `links`, the pages on the site that show them, to cite.",
  "The resource cv://summary is the whole CV as Markdown; the prompt assess_fit checks a job description against the CV.",
].join(" ");

/** The summary's address: a name of this server's own, not a place on the web. */
export const summaryUri = "cv://summary";

/** At most this many links after a result: a search can return dozens of skills, and the first ones matter most. */
const maxLinks = 10;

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
  server.registerResource(
    "summary",
    summaryUri,
    {
      title: "Mirel Nan's CV",
      description:
        "The whole public CV as Markdown, as published on the site: profile, experience, top skills, case studies, way of working, education, languages and contact.",
      mimeType: "text/markdown",
    },
    () => readSummary(deps),
  );
  server.registerPrompt(
    "assess_fit",
    {
      title: "Assess fit for a role",
      description:
        "Checks a job description against Mirel Nan's CV with this server's tools: each requirement Strong, Partial or Missing, with evidence and links.",
      argsSchema: z.object({
        job_description: z
          .string()
          .trim()
          .min(1)
          .max(jobDescriptionMaxLength)
          .describe("The job description: its requirements and responsibilities."),
      }),
    },
    ({ job_description }): GetPromptResult => {
      deps.recordRead("prompt:assess_fit", "ok");
      return {
        messages: [
          { role: "user", content: { type: "text", text: assessFitPrompt(job_description) } },
        ],
      };
    },
  );
  return server;
}

async function readSummary(deps: McpServerDeps): Promise<ReadResourceResult> {
  let text: string;
  try {
    text = await deps.summary();
  } catch (error) {
    // As for a tool: the SDK would send the error's message, so the client gets a fixed word and Sentry the error.
    deps.reportError(error);
    deps.recordRead("resource:summary", "unavailable");
    throw new ProtocolError(ProtocolErrorCode.InternalError, "unavailable");
  }
  deps.recordRead("resource:summary", "ok");
  return { contents: [{ uri: summaryUri, mimeType: "text/markdown", text }] };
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
  if (!result.ok) return failure(result.error);
  const content: CallToolResult["content"] = [{ type: "text", text: JSON.stringify(result.data) }];
  const links = await linksFor(name, result.data, deps);
  if (links.length > 0) content.push({ type: "text", text: JSON.stringify({ links }) });
  return { content };
}

/**
 * The pages on the site that show what a result returned, as absolute links for the client's model to cite: the
 * chat's chips, with no answer to match (`returnedSources`), built by code from the records' names, never by a model.
 * A failed read of the names costs the links, never the result.
 */
async function linksFor(
  name: string,
  data: unknown,
  deps: McpServerDeps,
): Promise<{ label: string; url: string }[]> {
  // The profile has no section of its own on the page: no names to read.
  if (name === "get_profile") return [];
  let catalog: SourceCatalog;
  try {
    const [experiences, skills, caseStudies] = await Promise.all([
      deps.repos.experiences.list(),
      deps.repos.skills.list(),
      deps.repos.caseStudies.list(),
    ]);
    catalog = { experiences, skills, caseStudies };
  } catch (error) {
    deps.reportError(error);
    return [];
  }
  const ids = returnedSources([{ name, data }], catalog).slice(0, maxLinks);
  return sourceLinks(ids, catalog).map(({ label, href }) => ({ label, url: `${siteUrl}${href}` }));
}

/** A tool error the client's model can read and act on: a fixed word, never a message from inside. */
function failure(error: string): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify({ error }) }], isError: true };
}
