import { cvToolDefinitions } from "@mirelnan/ai";
import type { ReactNode } from "react";
import { Card } from "@/components/card";
import { SectionHeading } from "@/components/section-heading";
import { assessFitPromptInfo, mcpEndpoint, mcpServerInfo, summaryResource } from "../catalog";
import { toolReference } from "../reference";
import { CopyEndpoint } from "./copy-endpoint";

/** A block of code or configuration: wrapped, never scrolled sideways (a scrolling block would need keyboard focus). */
function CodeBlock({ children }: { children: string }) {
  return (
    <pre className="rounded-lg border p-3 font-mono text-sm whitespace-pre-wrap wrap-anywhere">
      <code>{children}</code>
    </pre>
  );
}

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
  `Use ${assessFitPromptInfo.name} with this job description: …`,
  `Read ${summaryResource.uri} and sum up his last five years.`,
];

/**
 * The /mcp page's content: what the MCP server is, how to add it to each client (steps checked against each client's
 * own documentation on 2026-12-15), and its reference. The tools, the resource and the prompt are read from the same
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
        <CopyEndpoint endpoint={mcpEndpoint} />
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
            <ClientSetup title="Claude (web and desktop apps)">
              <ol className="flex list-decimal flex-col gap-1 pl-5 text-prose">
                <li>
                  Open Customize, then Connectors, and select + Add, then Add custom connector.
                </li>
                <li>Paste the address, select Continue, choose No sign-in, then Add.</li>
                <li>In a chat, turn it on from + and Connectors.</li>
              </ol>
              <p className="text-sm text-muted-foreground">
                Free plans can add one custom connector. On Team and Enterprise plans, an owner adds
                it in Organization settings, Connectors.
              </p>
            </ClientSetup>
            <ClientSetup title="Claude Code">
              <CodeBlock>{claudeCodeCommand}</CodeBlock>
              <p className="text-sm text-muted-foreground">
                Add <code className="font-mono">--scope user</code> to have it in every project.
              </p>
            </ClientSetup>
            <ClientSetup title="VS Code (GitHub Copilot)">
              <p className="text-prose">
                Run MCP: Add Server, choose HTTP and paste the address, or add it to{" "}
                <code className="font-mono">~/.copilot/mcp-config.json</code> (or a workspace&apos;s{" "}
                <code className="font-mono">.mcp.json</code>):
              </p>
              <CodeBlock>{vsCodeConfig}</CodeBlock>
            </ClientSetup>
            <ClientSetup title="ChatGPT">
              <p className="text-prose">
                On ChatGPT Business, Enterprise and Edu, on the web: in Plugins, select +, then Add
                custom MCP server, paste the address with no authentication, and create it as a
                plugin. An admin or owner adds it.
              </p>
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
            {assessFitPromptInfo.argument.description} At most{" "}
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
            Each network address can make 10 requests a minute and 80 a day; one question to an
            assistant takes 3 to 7. Every client together also shares a daily allowance. Past a
            limit the answer is 429, with the time to wait in Retry-After.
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
