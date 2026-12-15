import { cvToolDefinitions } from "@mirelnan/ai";
import type { ReactNode } from "react";
import { Card } from "@/components/card";
import { SectionHeading } from "@/components/section-heading";
import {
  assessFitPromptInfo,
  mcpAddressLimits,
  mcpEndpoint,
  mcpServerInfo,
  summaryResource,
} from "../catalog";
import { toolReference } from "../reference";
import { CodeBlock } from "./code-block";

function ClientSetup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card as="article" className="flex flex-col gap-3">
      <h3 className="text-base font-semibold">{title}</h3>
      {children}
    </Card>
  );
}

const vsCodeConfig = JSON.stringify(
  { mcpServers: { [mcpServerInfo.name]: { type: "http", url: mcpEndpoint } } },
  null,
  2,
);

const claudeCodeCommand = `claude mcp add --transport http ${mcpServerInfo.name} ${mcpEndpoint}`;

const examples = [
  "What has Mirel built with Angular, and which of that work did he own?",
  "Check this job description against his CV: …",
  `Read ${summaryResource.uri} and sum up his last five years.`,
];

/**
 * The /mcp page's content: what the MCP server is, how to add it to each client (steps checked against each client's
 * own documentation on 2026-12-15), and its reference. Only clients that connect from the visitor's own machine are
 * set out (owner decision, 2026-12-15): Claude's custom connectors and ChatGPT connect from their provider's cloud,
 * so everyone using them shares one network address and its limits; few features that work well, scaled later. The tools, the resource and the prompt are read from the same
 * definitions the server registers, so the page cannot drift from what a client lists.
 */
export function McpGuide() {
  const tools = toolReference(cvToolDefinitions);

  return (
    <div className="flex flex-col gap-14">
      <section aria-labelledby="mcp-address" className="flex max-w-3xl flex-col gap-4">
        <h2 id="mcp-address" className="text-base font-semibold">
          The server&apos;s address
        </h2>
        <CodeBlock label="Copy the address">{mcpEndpoint}</CodeBlock>
        <p className="text-prose">
          Add it to any assistant that connects to remote MCP servers over Streamable HTTP. There is
          no sign-in: every tool only reads the public CV. Then ask, for example:
        </p>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-prose">
          {examples.map((example) => (
            <li key={example}>{example}</li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="connect">
        <SectionHeading id="connect">Connect your assistant</SectionHeading>
        <div className="@container">
          <div className="grid gap-4 @2xl:grid-cols-2">
            <ClientSetup title="Claude Code">
              <CodeBlock label="Copy the Claude Code command">{claudeCodeCommand}</CodeBlock>
              <p className="text-sm text-muted-foreground">
                Add <code className="font-mono">--scope user</code> to have it in every project.
              </p>
              <p className="text-sm text-muted-foreground">
                For a fit check, paste the job description into a message. Claude Code splits a
                command&apos;s arguments at spaces, so the{" "}
                <code className="font-mono">{assessFitPromptInfo.name}</code> command would get only
                its first word, and refuses it.
              </p>
            </ClientSetup>
            <ClientSetup title="VS Code (GitHub Copilot)">
              <p className="text-prose">
                Run MCP: Add Server, choose HTTP and paste the address, or add it to{" "}
                <code className="font-mono">~/.copilot/mcp-config.json</code> (or a workspace&apos;s{" "}
                <code className="font-mono">.mcp.json</code>):
              </p>
              <CodeBlock label="Copy the VS Code configuration">{vsCodeConfig}</CodeBlock>
            </ClientSetup>
          </div>
        </div>
        <p className="mt-4 max-w-3xl text-sm text-muted-foreground">
          Another client: add a remote server by its URL, with no authentication.
        </p>
      </section>

      <section aria-labelledby="reference" className="flex flex-col gap-8">
        <div>
          <SectionHeading id="reference">Reference</SectionHeading>
          <p className="max-w-3xl text-prose">
            Server <code className="font-mono">{mcpServerInfo.name}</code>, Streamable HTTP,
            stateless: every request is a POST that stands alone. Every tool is read-only and
            returns JSON. A result that names roles, skills or case studies is followed by a second
            block, <code className="font-mono">{'{"links":[{"label","url"}]}'}</code>, with the
            pages of this site that show them, at most ten.
          </p>
        </div>

        <section aria-labelledby="tools" className="flex flex-col gap-4">
          <h3 id="tools" className="text-base font-semibold">
            Tools
          </h3>
          <div className="@container">
            <ul className="grid gap-4 @2xl:grid-cols-2">
              {tools.map((tool) => (
                <Card as="li" key={tool.name} className="flex flex-col gap-2">
                  <h4 className="font-mono text-base font-semibold">{tool.name}</h4>
                  <p className="text-prose">{tool.description}</p>
                  <p className="text-sm text-muted-foreground">
                    {tool.parameters.length === 0 ? (
                      "No input."
                    ) : (
                      <>
                        Input:{" "}
                        {tool.parameters.map((parameter, index) => (
                          <span key={parameter.name}>
                            {index > 0 ? "; " : null}
                            <code className="font-mono">{parameter.name}</code> ({parameter.type}
                            {parameter.required ? ", required" : ", optional"}
                            {parameter.limits.map((limit) => `, ${limit}`).join("")})
                          </span>
                        ))}
                      </>
                    )}
                  </p>
                </Card>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="resource" className="flex max-w-3xl flex-col gap-2">
          <h3 id="resource" className="text-base font-semibold">
            Resource
          </h3>
          <p className="text-prose">
            <code className="font-mono">{summaryResource.uri}</code> ({summaryResource.mimeType}):{" "}
            {summaryResource.description}
          </p>
        </section>

        <section aria-labelledby="prompt" className="flex max-w-3xl flex-col gap-2">
          <h3 id="prompt" className="text-base font-semibold">
            Prompt
          </h3>
          <p className="text-prose">
            <code className="font-mono">{assessFitPromptInfo.name}</code>:{" "}
            {assessFitPromptInfo.description} Its one argument:{" "}
            <code className="font-mono">{assessFitPromptInfo.argument.name}</code> (
            {assessFitPromptInfo.argument.description} From{" "}
            {assessFitPromptInfo.argument.minLength.toLocaleString("en-US")} to{" "}
            {assessFitPromptInfo.argument.maxLength.toLocaleString("en-US")} characters.) Your
            assistant&apos;s own model runs the check with the tools: this server never calls a
            model.
          </p>
        </section>

        <section aria-labelledby="errors" className="flex max-w-3xl flex-col gap-2">
          <h3 id="errors" className="text-base font-semibold">
            Errors
          </h3>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-prose">
            <li>
              A tool error is a fixed word: <code className="font-mono">not_found</code> for a slug
              the CV does not have (list first, then get), and{" "}
              <code className="font-mono">unavailable</code> when the CV could not be read.
            </li>
            <li>An input that does not match the tool&apos;s schema is refused before it runs.</li>
          </ul>
        </section>
      </section>

      <section aria-labelledby="limits" className="flex max-w-3xl flex-col">
        <SectionHeading id="limits">Limits and privacy</SectionHeading>
        <ul className="flex list-disc flex-col gap-2 pl-5 text-prose">
          <li>
            Each network address can make {mcpAddressLimits.perMinute} requests a minute and{" "}
            {mcpAddressLimits.perDay} a day; a question to an assistant takes a few, a fit check
            with {assessFitPromptInfo.name} 10 to 20. Every client together also shares a daily
            allowance. Past a limit the answer is 429, with the time to wait in Retry-After.
          </li>
          <li>
            An assistant that connects from its provider&apos;s cloud, rather than from your
            machine, shares one network address with everyone using it, so it reaches the limits
            sooner.
          </li>
          <li>
            A request from a page on another site is refused (403), as the MCP specification asks.
          </li>
          <li>
            Nothing you send is stored. The limits keep a count per network address for a day at
            most. The daily statistics keep numbers only: the requests, the tools called and how
            they ended, and the kind of client from a fixed list; never a search, a job description,
            a client&apos;s own name or an address.
          </li>
        </ul>
      </section>
    </div>
  );
}
