import type { EvidenceView } from "@mirelnan/ai";

/** A piece of evidence as the page shows it: the data's own words and labels, and where it is on the home page. */
export interface ShownEvidence extends EvidenceView {
  id: string;
  /** A place on the home page (`/#…` or `/?skill=…#…`), or null when the page has none (a personal project). */
  href: string | null;
}

/** Where a piece of evidence is on the home page, from its id alone: the page's anchors, as the chat's chips use them. */
export function evidenceHref(id: string): string | null {
  const [kind = "", slug = ""] = id.split(":");
  switch (kind) {
    case "career":
      return "/#experience";
    case "skill":
      return `/?skill=${slug}#skills`;
    case "highlight":
      return `/#experience-${slug}`;
    case "case-study":
      return `/#case-study-${slug}`;
    case "language":
      return "/#languages";
    case "education":
      return "/#education";
    default:
      // A personal project's highlight: the page has no projects section to link to.
      return null;
  }
}

/**
 * The evidence a match cites, as the page shows it (ADR 0018): every label, ownership and link built here and in
 * `buildEvidence` from the data, never by the model. The ids were checked against the list already; one without a
 * view is left out rather than shown bare.
 */
export function shownEvidence(
  ids: readonly string[],
  views: ReadonlyMap<string, EvidenceView>,
): ShownEvidence[] {
  return ids.flatMap((id) => {
    const view = views.get(id);
    return view === undefined ? [] : [{ id, ...view, href: evidenceHref(id) }];
  });
}
