import type { Metadata } from "next";
import { caseStudyCards } from "@/features/portfolio/case-studies";
import { CaseStudies } from "@/features/portfolio/components/case-studies";
import { EducationAndLanguages } from "@/features/portfolio/components/education-languages";
import { Experience } from "@/features/portfolio/components/experience";
import { E2eErrorTrigger } from "@/components/e2e-error-trigger";
import { ChatButton } from "@/features/chat/components/chat-button";
import { JobMatchCard } from "@/features/job-match/components/job-match-card";
import { Hero } from "@/features/portfolio/components/hero";
import { Highlights } from "@/features/portfolio/components/highlights";
import { HowIWork } from "@/features/portfolio/components/how-i-work";
import { PageSection } from "@/components/layout/page-section";
import { Skills } from "@/features/portfolio/components/skills";
import { highlightCards } from "@/features/portfolio/highlights";
import { portfolioMetadata } from "@/features/portfolio/metadata";
import {
  getCaseStudies,
  getCurrentMonth,
  getEducation,
  getExperiences,
  getIndustries,
  getLanguages,
  getProducts,
  getProjects,
  getProfile,
  getSkills,
  getWorkflow,
} from "@/features/portfolio/queries";
import { skillGroups, topSkills } from "@/features/portfolio/skills";
import { jsonLdText, profilePageJsonLd } from "@/features/portfolio/structured-data";
import { workflowIntro } from "@/features/portfolio/workflow";
import { siteUrl } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
  const [profile, experiences] = await Promise.all([getProfile(), getExperiences()]);
  // Experiences come newest first, so the first one is the current role.
  return portfolioMetadata(profile, experiences[0]?.role);
}

export default async function HomePage() {
  const [
    profile,
    experiences,
    projects,
    products,
    industries,
    skills,
    caseStudies,
    workflow,
    education,
    languages,
    currentMonth,
  ] = await Promise.all([
    getProfile(),
    getExperiences(),
    getProjects(),
    getProducts(),
    getIndustries(),
    getSkills(),
    getCaseStudies(),
    getWorkflow(),
    getEducation(),
    getLanguages(),
    getCurrentMonth(),
  ]);

  const groups = skillGroups(skills, experiences, projects, currentMonth);
  const top = topSkills(groups, skills, 12);
  const [role = profile.headline] = profile.headline.split(" · ");
  const jsonLd = profilePageJsonLd({
    profile,
    role,
    knowsAbout: [...top.map((skill) => skill.name), ...profile.competencies],
    education,
    url: siteUrl,
  });

  return (
    <>
      {/* Structured data for search and AI: our own records, with "<" escaped (see jsonLdText). */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(jsonLd) }} />

      {/* Compared here, not in a helper (ADR 0013): a false build leaves the chat's button out of the page. */}
      {/* Every section sits in a PageSection: full-width backgrounds alternating from the hero down, plain, band,
          plain…; the sections inside know nothing of them. */}
      <PageSection tone="plain">
        <Hero
          profile={profile}
          action={process.env.CHAT_ENABLED === "true" ? <ChatButton /> : null}
          aside={process.env.JOB_MATCH_ENABLED === "true" ? <JobMatchCard /> : null}
        />
      </PageSection>
      <PageSection tone="band">
        <Highlights cards={highlightCards(experiences, projects, caseStudies)} />
      </PageSection>
      <PageSection tone="plain">
        <Experience
          experiences={experiences}
          products={products}
          industries={industries}
          skills={skills}
          currentMonth={currentMonth}
        />
      </PageSection>
      <PageSection tone="band">
        <Skills groups={groups} top={top} />
      </PageSection>
      <PageSection tone="plain">
        <CaseStudies cards={caseStudyCards(caseStudies, experiences, projects, skills)} />
      </PageSection>
      <PageSection tone="band">
        <HowIWork intro={workflowIntro(profile.summary)} steps={workflow} />
      </PageSection>
      <PageSection tone="plain">
        <EducationAndLanguages education={education} languages={languages} />
      </PageSection>
      {/* Test hook for error.tsx, only in CI builds (E2E_ERROR_PAGES); a ternary, so other builds drop it. */}
      {process.env.E2E_ERROR_PAGES === "true" ? <E2eErrorTrigger boundary="page" /> : null}
    </>
  );
}
