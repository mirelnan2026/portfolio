import { siteUrl } from "@/lib/site";
import { jobDescriptionMaxLength } from "./assess-fit";

/**
 * What the MCP server offers besides its tools, described once: the server registers them with these words and the
 * /mcp page documents them with the same, so the page cannot drift from what a client lists.
 */

/** The address a client adds: the route of this site (ADR 0023). */
export const mcpEndpoint = `${siteUrl}/api/mcp`;

/** How the server names itself to a client in the handshake. */
export const mcpServerInfo = { name: "mirelnan-cv", version: "1.0.0" };

/** The summary resource: the text of /llms.txt. Its address is a name of this server's own, not a place on the web. */
export const summaryResource = {
  name: "summary",
  uri: "cv://summary",
  title: "Mirel Nan's CV",
  description:
    "The whole public CV as Markdown, as published on the site: profile, experience, top skills, case studies, way of working, education, languages and contact.",
  mimeType: "text/markdown",
} as const;

/** The fit prompt: job match's rules for the client's own model. */
export const assessFitPromptInfo = {
  name: "assess_fit",
  title: "Assess fit for a role",
  description:
    "Checks a job description against Mirel Nan's CV with this server's tools: each requirement Strong, Partial or Missing, with evidence and links.",
  argument: {
    name: "job_description",
    description: "The job description: its requirements and responsibilities.",
    maxLength: jobDescriptionMaxLength,
  },
} as const;

/**
 * The requests each network address may make, which the route's limiters enforce and the /mcp page states, so the
 * two cannot differ. Everyone's daily allowance is not here: its number stays in the environment (a public figure
 * would say how many requests take the server offline for the day).
 */
export const mcpAddressLimits = { perMinute: 10, perDay: 80 } as const;
