/**
 * The home page's sections, in the page's order (owner decision, 2026-12-15: the evidence first, then the way of
 * working, the skills before the roles, education after them, the case studies to close the CV): the header's
 * navigation links to them by these ids. For developers, after them, is not part of the CV and has no link.
 */
export const pageSections = [
  { id: "highlights", label: "Highlights" },
  { id: "how-i-work", label: "How I work" },
  { id: "skills", label: "Skills" },
  { id: "experience", label: "Experience" },
  { id: "education", label: "Education" },
  { id: "case-studies", label: "Case studies" },
] as const;
