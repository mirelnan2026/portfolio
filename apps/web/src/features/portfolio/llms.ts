import type {
  CaseStudy,
  Education,
  Experience,
  Language,
  Profile,
  Project,
  Skill,
  WorkflowStep,
  YearMonth,
} from "@mirelnan/domain";
import { tenureLabel, yearRange } from "./format";
import { type SkillItem, skillGroups, topSkills } from "./skills";

export interface LlmsInput {
  profile: Profile;
  experiences: Experience[];
  skills: SkillItem[];
  caseStudies: CaseStudy[];
  workflow: WorkflowStep[];
  education: Education[];
  languages: Language[];
  url: string;
}

/**
 * The site as Markdown for AI search (llmstxt.org): the same records the page shows, as self-contained
 * statements. Owned highlights say so; products are left out, since they are context, not claims.
 */
export function llmsTxt(input: LlmsInput): string {
  const { profile, experiences, skills, caseStudies, workflow, education, languages, url } = input;
  const lines = [`# ${profile.name}`, "", `> ${profile.headline}`, "", profile.summary];

  lines.push("", "## Experience");
  for (const experience of experiences) {
    lines.push(
      "",
      `### ${experience.role}, ${experience.company} (${yearRange(experience.period)})`,
      "",
      ...experience.highlights.map(
        (highlight) => `- ${highlight.body}${highlight.ownership === "owned" ? " (owned)" : ""}`,
      ),
    );
  }

  lines.push(
    "",
    "## Top skills",
    "",
    ...skills.map((skill) => `- ${skill.name}: ${tenureLabel(skill.months).spoken}`),
  );

  lines.push("", "## Case studies");
  for (const caseStudy of caseStudies) {
    lines.push(
      "",
      `### [${caseStudy.title}](${url}/#case-study-${caseStudy.slug})`,
      "",
      `- Context: ${caseStudy.context}`,
      `- Approach: ${caseStudy.approach}`,
      `- Outcome: ${caseStudy.outcome}`,
      `- What it shows: ${caseStudy.whatItShows}`,
    );
  }

  lines.push(
    "",
    "## How I work",
    "",
    ...workflow.map((step) => `- ${step.title}: ${step.body}`),
    "",
    "## Education",
    "",
    ...education.map(
      (entry) =>
        `- ${entry.degree}, ${entry.institution} (${String(entry.startYear)}–${String(entry.endYear)})`,
    ),
    "",
    "## Languages",
    "",
    ...languages.map(
      (language) =>
        `- ${language.name}: ${language.proficiency}${language.cefrLevel === null ? "" : ` (${language.cefrLevel})`}`,
    ),
    "",
    "## Contact",
    "",
    `- Website: ${url}`,
    `- LinkedIn: ${profile.linkedinUrl}`,
    `- Email: ${profile.email}`,
    "",
  );
  return lines.join("\n");
}

/** The records the site summary is written from, as the repositories return them. */
export interface SiteRecords {
  profile: Profile;
  experiences: Experience[];
  projects: Project[];
  skills: Skill[];
  caseStudies: CaseStudy[];
  workflow: WorkflowStep[];
  education: Education[];
  languages: Language[];
}

/** How many skills the summary states: the page's top skills, always visible. */
const summarySkillCount = 12;

/**
 * The site summary from the records: /llms.txt, and the MCP server's `cv://summary` (passed in by `app/`), so the two
 * cannot differ. The skills are the page's top 12, with their tenure up to `currentMonth`.
 */
export function siteSummary(records: SiteRecords, currentMonth: YearMonth, url: string): string {
  const { projects, skills, ...rest } = records;
  const groups = skillGroups(skills, records.experiences, projects, currentMonth);
  return llmsTxt({ ...rest, skills: topSkills(groups, skills, summarySkillCount), url });
}
