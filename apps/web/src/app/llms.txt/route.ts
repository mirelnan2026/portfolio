import { siteSummary } from "@/features/portfolio/llms";
import {
  getCaseStudies,
  getCurrentMonth,
  getEducation,
  getExperiences,
  getLanguages,
  getProfile,
  getProjects,
  getSkills,
  getWorkflow,
} from "@/features/portfolio/queries";
import { siteUrl } from "@/lib/site";

/** /llms.txt, built from the same cached reads as the page, so it is prerendered and cannot drift from it. */
export async function GET() {
  const [
    profile,
    experiences,
    projects,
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
    getSkills(),
    getCaseStudies(),
    getWorkflow(),
    getEducation(),
    getLanguages(),
    getCurrentMonth(),
  ]);
  const text = siteSummary(
    { profile, experiences, projects, skills, caseStudies, workflow, education, languages },
    currentMonth,
    siteUrl,
  );
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
