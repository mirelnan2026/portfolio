import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageSection } from "@/components/layout/page-section";
import { McpGuide } from "@/features/mcp/components/mcp-guide";

// Behind the same comparison: with the flag off the route is a 404, and its title and description would otherwise
// still be in its HTML (as for job match).
export const metadata: Metadata =
  process.env.MCP_ENABLED === "true"
    ? {
        title: "Use my CV from your AI assistant",
        description:
          "Add the CV's MCP server to Claude Code, VS Code or another assistant: read-only tools, a summary and a fit check.",
        alternates: { canonical: "/mcp" },
      }
    : {};

/**
 * The MCP server's documentation (ADR 0023): how to add it to an assistant, and its reference. Behind the server's own
 * switch, compared here inline (ADR 0013), so a build with it off has neither the server nor this page.
 */
export default function McpPage() {
  // A ternary, never `if (…) notFound()` before the JSX: only a branch the build can see is dead drops the page's
  // client code (the job match lesson, 2026-12-07).
  return process.env.MCP_ENABLED === "true" ? (
    <PageSection tone="plain">
      <div className="flex flex-col gap-10">
        <header className="flex max-w-3xl flex-col gap-3">
          <h1 className="text-display font-semibold">Use my CV from your AI assistant</h1>
          <p className="text-prose">
            An MCP server gives your assistant read-only tools over the CV on this site, so it can
            answer your questions about my work from the CV itself, with links to where the site
            shows it.
          </p>
        </header>
        <McpGuide />
      </div>
    </PageSection>
  ) : (
    notFound()
  );
}
