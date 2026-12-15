import { PlugIcon } from "lucide-react";
import { LinkCard } from "@/components/link-card";

/**
 * The home page's way into the MCP server's page, a list item of the "For developers" section (passed by `app/`,
 * since features do not import each other). Its title is the page's `h1`; a `h3` under the section's `h2`.
 */
export function McpCard() {
  return (
    <li className="grid">
      <LinkCard
        href="/mcp"
        title="Use my CV from your AI assistant"
        description="Connect Claude, VS Code or ChatGPT to the CV through MCP."
        icon={PlugIcon}
        headingLevel={3}
      />
    </li>
  );
}
