import type { SourceCatalog } from "@mirelnan/ai";

/** A record as a label and its place on the home page: a fragment, with a skill selection at most. */
export interface SourceLink {
  label: string;
  href: string;
}

/** The working method has no slug: one section of the page holds it. */
const workflowLink: SourceLink = { label: "How Mirel works", href: "/#how-i-work" };

function linkOf(id: string, catalog: SourceCatalog): SourceLink | null {
  if (id === "workflow") {
    return workflowLink;
  }
  const separator = id.indexOf(":");
  const kind = id.slice(0, separator);
  const slug = id.slice(separator + 1);
  switch (kind) {
    case "experience": {
      const experience = catalog.experiences.find((item) => item.slug === slug);
      return experience
        ? { label: `${experience.company} · ${experience.role}`, href: `/#experience-${slug}` }
        : null;
    }
    case "skill": {
      const skill = catalog.skills.find((item) => item.slug === slug);
      return skill ? { label: skill.name, href: `/?skill=${slug}#skills` } : null;
    }
    case "case-study": {
      const study = catalog.caseStudies.find((item) => item.slug === slug);
      return study ? { label: study.title, href: `/#case-study-${slug}` } : null;
    }
    default:
      return null;
  }
}

/**
 * Each source id as a label and a place on the page, built here from the repositories' names and the page's anchors,
 * never by a model: the chat's chips under an answer (ADR 0016) and the MCP server's links after a tool's result. An id
 * the catalog does not have is left out.
 */
export function sourceLinks(ids: readonly string[], catalog: SourceCatalog): SourceLink[] {
  return ids.flatMap((id) => {
    const link = linkOf(id, catalog);
    return link === null ? [] : [link];
  });
}
