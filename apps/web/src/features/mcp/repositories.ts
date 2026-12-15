import type { CvRepositories } from "@mirelnan/ai";

/**
 * The ports with every `getBySlug` answered from the port's own `list()`. Over cached reads (`cachedReads`), a slug
 * an MCP client sends, known or not, costs no database read once the list is kept, and leaves no entry of its own in
 * the cache, so a client sending made-up slugs can neither reach Neon nor push real entries out. The Drizzle adapter
 * loads `list()` and `getBySlug()` with the same loader, so the record is the same either way.
 */
export function withSlugsFromLists(repos: CvRepositories): CvRepositories {
  const { experiences, projects, caseStudies } = repos;
  return {
    ...repos,
    experiences: {
      list: () => experiences.list(),
      getBySlug: async (slug) =>
        (await experiences.list()).find((item) => item.slug === slug) ?? null,
    },
    projects: {
      list: () => projects.list(),
      getBySlug: async (slug) => (await projects.list()).find((item) => item.slug === slug) ?? null,
    },
    caseStudies: {
      list: () => caseStudies.list(),
      getBySlug: async (slug) =>
        (await caseStudies.list()).find((item) => item.slug === slug) ?? null,
    },
  };
}
