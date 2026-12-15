import type { CvRepositories } from "@mirelnan/ai";
import { describe, expect, it, vi } from "vitest";
import { cachedReads } from "@/server/cached-repositories";
import { withSlugsFromLists } from "./repositories";

// Only the fields the lookup reads: the records travel through untouched.
const experience = { slug: "acme", company: "Acme" };
const project = { slug: "portfolio", name: "Portfolio" };
const caseStudy = { slug: "billing", title: "Billing" };

function fakeRepos() {
  const unexpected = vi.fn(() => Promise.reject(new Error("getBySlug reached the database")));
  const list = <T>(items: T[]) => vi.fn(() => Promise.resolve(items));
  const repos = {
    profile: { get: vi.fn(() => Promise.resolve({ name: "Mirel Nan" })) },
    experiences: { list: list([experience]), getBySlug: unexpected },
    projects: { list: list([project]), getBySlug: unexpected },
    caseStudies: { list: list([caseStudy]), getBySlug: unexpected },
    skills: { list: list([]) },
    workflow: { list: list([]) },
    languages: { list: list([]) },
    education: { list: list([]) },
  };
  return { repos: repos as unknown as CvRepositories, fakes: repos, unexpected };
}

describe("withSlugsFromLists", () => {
  it.each([
    ["experiences", "acme", experience],
    ["projects", "portfolio", project],
    ["caseStudies", "billing", caseStudy],
  ] as const)("finds a %s record by its slug in the list", async (port, slug, record) => {
    const { repos, unexpected } = fakeRepos();
    await expect(withSlugsFromLists(repos)[port].getBySlug(slug)).resolves.toEqual(record);
    expect(unexpected).not.toHaveBeenCalled();
  });

  it.each(["experiences", "projects", "caseStudies"] as const)(
    "answers null for a slug %s does not have",
    async (port) => {
      const { repos } = fakeRepos();
      await expect(withSlugsFromLists(repos)[port].getBySlug("nowhere")).resolves.toBeNull();
    },
  );

  it("leaves the other ports and the lists as they are", async () => {
    const { repos, fakes } = fakeRepos();
    const wrapped = withSlugsFromLists(repos);
    expect(wrapped.profile).toBe(repos.profile);
    expect(wrapped.skills).toBe(repos.skills);
    await expect(wrapped.experiences.list()).resolves.toEqual([experience]);
    expect(fakes.experiences.list).toHaveBeenCalledOnce();
  });

  it("over cached reads, reads each list once however many slugs a client sends, made-up ones included", async () => {
    const { repos, fakes, unexpected } = fakeRepos();
    const wrapped = withSlugsFromLists(cachedReads(repos));
    for (let i = 0; i < 200; i += 1) await wrapped.experiences.getBySlug(`made-up-${String(i)}`);
    await expect(wrapped.experiences.getBySlug("acme")).resolves.toEqual(experience);
    expect(fakes.experiences.list).toHaveBeenCalledOnce();
    expect(unexpected).not.toHaveBeenCalled();
  });
});
