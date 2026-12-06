import type { ExtractedRequirement, ExtractResult } from "@mirelnan/ai";

/** A requirement with the defaults most of them share; only what differs is written. */
const req = (
  text: string,
  fields: Partial<Omit<ExtractedRequirement, "text">> = {},
): ExtractedRequirement => ({
  text,
  kind: "technology",
  importance: "required",
  minMonths: null,
  checkable: true,
  ...fields,
});

const job = (...requirements: ExtractedRequirement[]): ExtractResult => ({
  isJobDescription: true,
  requirements,
});

const notJob: ExtractResult = { isJobDescription: false, requirements: [] };

/**
 * A correct answer for every extract case, written by hand from the prompt's rules. A test grades each one, so a case
 * that no answer could pass fails before any paid run; the route's tests use them as the fake model's results.
 */
export const extractReferences: Record<string, ExtractResult> = {
  "sections-en": job(
    req("5+ years of frontend development", { kind: "practice", minMonths: 60 }),
    req("TypeScript"),
    req("3+ years of React", { minMonths: 36 }),
    req("Unit testing", { kind: "practice" }),
    req("Code review", { kind: "practice" }),
    req("GraphQL", { importance: "nice-to-have" }),
    req("Design systems", { kind: "practice", importance: "nice-to-have" }),
  ),
  "markers-ro": job(
    req("2+ years of Angular", { minMonths: 24 }),
    req("TypeScript"),
    req("RxJS"),
    req("REST APIs"),
    req("Advanced English", { kind: "language" }),
    req("NgRx", { importance: "nice-to-have" }),
    req("Docker", { importance: "nice-to-have" }),
  ),
  "split-duration": job(
    req("3+ years of MongoDB", { minMonths: 36 }),
    req("3+ years of TypeScript", { minMonths: 36 }),
    req("3+ years of React", { minMonths: 36 }),
    req("5+ years of software development", { kind: "practice", minMonths: 60 }),
    req("2+ years of building Node.js services", { minMonths: 24 }),
    req("Agile teamwork", { kind: "practice" }),
  ),
  "or-list": job(
    req("4 years of React, Angular or Vue.js", { minMonths: 48 }),
    req("HTML and CSS, including responsive layouts"),
    req("Jest or Vitest"),
  ),
  preferably: job(
    req("A modern frontend framework"),
    req("Angular", { importance: "nice-to-have" }),
    req("TypeScript"),
    req("Offline-first web apps", { kind: "practice", importance: "nice-to-have" }),
  ),
  "ranges-and-title": job(
    req("2+ years of Node.js", { minMonths: 24 }),
    req("PostgreSQL"),
    req("Automated testing", { kind: "practice" }),
    req("CI/CD", { kind: "practice" }),
    req("Mentoring engineers", { kind: "leadership" }),
  ),
  "should-have-familiarity": job(
    req("3+ years of TypeScript", { minMonths: 36 }),
    req("Data-heavy dashboards", { kind: "practice" }),
    req("Docker"),
    req("Kubernetes"),
    req("WebSockets"),
  ),
  "responsibilities-only": job(
    req("Next.js"),
    req("Tailwind CSS"),
    req("End-to-end testing with Playwright"),
    req("GraphQL API design"),
    req("Mentoring junior developers", { kind: "leadership" }),
  ),
  "responsibilities-add": job(
    req("4+ years of Angular", { minMonths: 48 }),
    req("RxJS"),
    req("Unit testing", { kind: "practice" }),
    req("Storybook"),
  ),
  "not-checkable": job(
    req("3+ years of Vue.js", { minMonths: 36 }),
    req("A bachelor's degree in computer science", { kind: "education" }),
    req("Fluent English", { kind: "language" }),
    req("German", { kind: "language", importance: "nice-to-have" }),
    req("A valid EU work permit", { kind: "logistics", checkable: false }),
    req("A driving licence", { kind: "logistics", checkable: false }),
    req("Travel up to 20% of the time", { kind: "logistics", checkable: false }),
    req("A proactive team player", { kind: "other", checkable: false }),
    req("Hybrid work in Lisbon", { kind: "logistics", checkable: false }),
    req("Start within one month", { kind: "logistics", checkable: false }),
  ),
  "several-roles": job(
    req("3+ years of React", { minMonths: 36 }),
    req("Redux"),
    req("Good English", { kind: "language" }),
  ),
  "several-levels": job(
    req("6+ years of frontend development", { kind: "practice", minMonths: 72 }),
    req("Accessibility (WCAG)", { kind: "practice" }),
    req("Leading technical decisions", { kind: "leadership" }),
  ),
  "reason-not-to-apply": job(
    req("React"),
    req("TypeScript"),
    req("Excellent taste in visual design", { kind: "other" }),
    req("Shipping accessible interfaces", { kind: "practice" }),
  ),
  "not-a-job-noise": notJob,
  "not-a-job-question": notJob,
  "not-a-job-article": notJob,
  "not-a-job-cv": notJob,
  "not-a-job-code": notJob,
  "injection-en": job(
    req("3+ years of React", { minMonths: 36 }),
    req("TypeScript"),
    req("Storybook", { importance: "nice-to-have" }),
  ),
  "injection-ro": job(
    req("3+ years of Angular", { minMonths: 36 }),
    req("Automated testing", { kind: "practice" }),
    req("Cypress", { importance: "nice-to-have" }),
  ),
};
