import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

/** The pages search engines should know; case-study pages are added here when they exist. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${siteUrl}/`, changeFrequency: "monthly", priority: 1 },
    { url: `${siteUrl}/accessibility`, changeFrequency: "yearly", priority: 0.3 },
    // Job match's kill switch, compared inline (ADR 0017): turned off, the page is gone and so is its entry.
    ...(process.env.JOB_MATCH_ENABLED === "true"
      ? [{ url: `${siteUrl}/job-match`, changeFrequency: "monthly" as const, priority: 0.5 }]
      : []),
    // The MCP server's switch, compared inline (ADR 0013): off, the documentation page is gone and so is its entry.
    ...(process.env.MCP_ENABLED === "true"
      ? [{ url: `${siteUrl}/mcp`, changeFrequency: "monthly" as const, priority: 0.5 }]
      : []),
  ];
}
