import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageSection } from "@/components/layout/page-section";
import { JobMatchPanel } from "@/features/job-match/components/job-match-panel";

// Behind the same comparison: with the flag off the route is a 404, and its title and description would otherwise
// still be in its HTML (found by the flag-off build check, 2026-12-08).
export const metadata: Metadata =
  process.env.JOB_MATCH_ENABLED === "true"
    ? {
        title: "Match me to your role",
        description:
          "Paste a job description: each requirement gets the evidence from the CV and how well it matches.",
        alternates: { canonical: "/job-match" },
      }
    : {};

/**
 * Job match (ADR 0018): the visitor pastes a job description and reads, requirement by requirement, the evidence in
 * the CV. Its own route, so the home page stays static. Behind its kill switch (ADR 0017): the comparison is written
 * here, inline, so a build with the flag off has no page and no client code for it.
 */
export default function JobMatchPage() {
  // A ternary, never `if (…) notFound()` before the JSX: only a branch the build can see is dead drops the panel's
  // client code (an early return kept "Analyse the match" in `.next/static`, 2026-12-07).
  return process.env.JOB_MATCH_ENABLED === "true" ? (
    <PageSection tone="plain">
      <div className="flex flex-col gap-10">
        <header className="flex max-w-3xl flex-col gap-3">
          <h1 className="text-display font-semibold">Match me to your role</h1>
          <p className="text-prose">
            Paste a job description. Each requirement gets the evidence from the CV and how well it
            matches. Set how important each requirement is to you; the bar and the summary follow.
          </p>
        </header>
        <JobMatchPanel />
      </div>
    </PageSection>
  ) : (
    notFound()
  );
}
