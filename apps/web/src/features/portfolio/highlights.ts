import type { CaseStudy, Experience, Project } from "@mirelnan/domain";
import { yearRange } from "./format";

/** One card in the Highlights section. */
export interface HighlightCard {
  title: string;
  body: string;
  /** The "Owned" pill: a role's owned work. A project has no ownership (it is all the owner's), so never set there. */
  owned: boolean;
  /** Where it happened: "JWP Connatix, 2025–2026" (the phase's years when there is one), or "mirelnan.dev ·
   * Personal project · 2026–present". */
  place: string;
  /** The role in the timeline, or the project's case study; null when a project has none (no projects section). */
  href: string | null;
}

/** The featured highlights of the roles and the personal projects, in the order of their rank. */
export function highlightCards(
  experiences: Experience[],
  projects: Project[],
  caseStudies: CaseStudy[],
): HighlightCard[] {
  const fromRoles = experiences.flatMap((experience) =>
    experience.highlights.flatMap((highlight) => {
      if (highlight.featured === null) return [];
      const phase = experience.phases.find((item) => item.slug === highlight.phaseSlug);
      return [
        {
          rank: highlight.featured.rank,
          card: {
            title: highlight.featured.title,
            body: highlight.body,
            owned: highlight.ownership === "owned",
            place: `${experience.company}, ${yearRange((phase ?? experience).period)}`,
            href: `#experience-${experience.slug}`,
          },
        },
      ];
    }),
  );
  const fromProjects = projects.flatMap((project) => {
    const story = caseStudies.find(
      ({ about }) => about.kind === "project" && about.projectSlug === project.slug,
    );
    return project.highlights.flatMap((highlight) =>
      highlight.featured === null
        ? []
        : [
            {
              rank: highlight.featured.rank,
              card: {
                title: highlight.featured.title,
                body: highlight.body,
                owned: false,
                place: `${project.name} · Personal project · ${yearRange(project.period)}`,
                href: story === undefined ? null : `#case-study-${story.slug}`,
              },
            },
          ],
    );
  });
  return [...fromRoles, ...fromProjects]
    .toSorted((a, b) => a.rank - b.rank)
    .map(({ card }) => card);
}
