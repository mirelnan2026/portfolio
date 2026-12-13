import type { Source } from "@mirelnan/domain";

/** The approved documents. Every claim in this package points to one of them with `sourceSlug`. */
export const sources = [
  { slug: "cv", kind: "cv", title: "CV: Senior Frontend Engineer" },
  { slug: "jwx-brief", kind: "employment-brief", title: "JWX engagement brief, 2023–2026" },
  { slug: "sware-brief", kind: "employment-brief", title: "Sware engagement brief, 2020–2023" },
  { slug: "skills-matrix", kind: "skills-matrix", title: "Skills matrix: technologies per role" },
  { slug: "portfolio-brief", kind: "project-brief", title: "Portfolio project brief" },
] satisfies Source[];
