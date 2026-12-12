import type { Experience } from "@mirelnan/domain";
import { usedSkills } from "./skill-usages";

/**
 * One contract, two phases, as in the brief (the months between them belong to neither). The CV's bullets cover
 * the whole contract; the brief adds only the work the CV does not mention.
 */
export const sware = {
  slug: "sware",
  company: "Sware",
  role: "Frontend Engineer (Angular)",
  employmentType: "contract",
  workMode: "remote",
  location: null,
  period: { start: "2020-09", end: "2023-02" },
  phases: [
    {
      slug: "document-authoring",
      title: "Validation document authoring",
      period: { start: "2020-09", end: "2021-04" },
      industrySlug: "life-sciences",
      summary:
        "Feature work on the authoring side of a validation platform: the canvas editor, document links and " +
        "impact assessment, and the move to a new design, plus the Angular 11 upgrade and the switch to Jest.",
      sourceSlug: "sware-brief",
    },
    {
      slug: "validation-platform",
      title: "Platform: marketplace, administration and access",
      period: { start: "2021-09", end: "2023-02" },
      industrySlug: "life-sciences",
      summary:
        "Feature work on the platform around the documents: a marketplace of validation packages, company " +
        "administration, single sign-on and MFA, traceability, test execution, the audit trail and access control.",
      sourceSlug: "sware-brief",
    },
  ],
  highlights: [
    {
      body:
        "Built web applications in Angular (versions 10 to 13) with Angular Material and Syncfusion component " +
        "libraries.",
      ownership: "contributed",
      featured: null,
      phaseSlug: null,
      sourceSlug: "cv",
    },
    {
      body:
        "Implemented reactive state management with NGXS and RxJS, and built reusable components and " +
        "responsive layouts.",
      ownership: "contributed",
      featured: null,
      phaseSlug: null,
      sourceSlug: "cv",
    },
    {
      body: "Upgraded the Angular application from version 10 to 11 in a single change.",
      ownership: "owned",
      featured: null,
      phaseSlug: "document-authoring",
      sourceSlug: "sware-brief",
    },
    {
      body: "Set up Jest for the application's unit tests in my first week on the project.",
      ownership: "owned",
      featured: null,
      phaseSlug: "document-authoring",
      sourceSlug: "sware-brief",
    },
    {
      body:
        "A canvas editor on Syncfusion Diagrams where validation templates and documents are built, previewed " +
        "and run.",
      ownership: "contributed",
      featured: null,
      phaseSlug: "document-authoring",
      sourceSlug: "sware-brief",
    },
    {
      body: "Links between documents and an impact assessment, in the editor and in the runtime view.",
      ownership: "contributed",
      featured: null,
      phaseSlug: "document-authoring",
      sourceSlug: "sware-brief",
    },
    {
      body: "Moving the screens to a new design: button styles, the component theme and a new icon set.",
      ownership: "contributed",
      featured: null,
      phaseSlug: "document-authoring",
      sourceSlug: "sware-brief",
    },
    {
      body: "A marketplace of validation packages: creating, sharing, publishing, requesting and approving them.",
      ownership: "contributed",
      featured: null,
      phaseSlug: "validation-platform",
      sourceSlug: "sware-brief",
    },
    {
      body: "Company administration with parent and child companies, and assigning users across them.",
      ownership: "contributed",
      featured: null,
      phaseSlug: "validation-platform",
      sourceSlug: "sware-brief",
    },
    {
      body:
        "Single sign-on users, several identity providers and multi-factor authentication in the user's " +
        "profile.",
      ownership: "contributed",
      featured: null,
      phaseSlug: "validation-platform",
      sourceSlug: "sware-brief",
    },
    {
      body:
        "Traceability matrix generation, test execution with deviations, and audit trail filters for a " +
        "GxP-regulated product.",
      ownership: "contributed",
      featured: null,
      phaseSlug: "validation-platform",
      sourceSlug: "sware-brief",
    },
    {
      body: "Access control with user groups, access requests and grants.",
      ownership: "contributed",
      featured: null,
      phaseSlug: "validation-platform",
      sourceSlug: "sware-brief",
    },
  ],
  skills: [
    {
      skillSlug: "angular",
      phaseSlug: null,
      contextNote: "Angular 10 to 13 over the contract; the upgrade to 11 was mine.",
      sourceSlug: "sware-brief",
    },
    ...usedSkills("cv", ["typescript", "javascript", "rxjs"]),
    {
      skillSlug: "ngxs",
      phaseSlug: "validation-platform",
      contextNote: "The application's store, from 2021.",
      sourceSlug: "sware-brief",
    },
    ...usedSkills("cv", ["angular-material"]),
    {
      skillSlug: "syncfusion",
      phaseSlug: null,
      contextNote:
        "Diagrams for the canvas editor, the rich text editor and navigation components.",
      sourceSlug: "sware-brief",
    },
    {
      skillSlug: "jest",
      phaseSlug: "document-authoring",
      contextNote: "Set up for the unit tests in place of the original runner.",
      sourceSlug: "sware-brief",
    },
    {
      skillSlug: "react",
      phaseSlug: "validation-platform",
      contextNote:
        "The templates the export service renders to PDF: the header, the approvers list and the layout.",
      sourceSlug: "sware-brief",
    },
    ...usedSkills("skills-matrix", ["rest-apis"]),
    {
      skillSlug: "ci-cd",
      phaseSlug: null,
      contextNote:
        "Changes built and delivered through the team's CI pipelines across several environments.",
      sourceSlug: "sware-brief",
    },
    ...usedSkills("skills-matrix", [
      "html5",
      "html",
      "css3",
      "sass",
      "single-page-applications",
      "responsive-web-design",
    ]),
    {
      skillSlug: "sentry",
      phaseSlug: null,
      contextNote: "Fixed production errors it reported.",
      sourceSlug: "sware-brief",
    },
    {
      skillSlug: "nodejs",
      phaseSlug: "validation-platform",
      contextNote:
        "The service that exports the validation documents to PDF: the printed layout and one endpoint.",
      sourceSlug: "sware-brief",
    },
    ...usedSkills("skills-matrix", ["nestjs", "git"]),
    {
      skillSlug: "bitbucket",
      phaseSlug: null,
      contextNote: "Every change through a pull request.",
      sourceSlug: "sware-brief",
    },
    ...usedSkills("skills-matrix", [
      "aws",
      "scrum",
      "code-review",
      "pair-programming",
      "jira",
      "css",
      "oop",
    ]),
  ],
  products: [{ productSlug: "res-q", phaseSlug: null }],
  sourceSlug: "cv",
} satisfies Experience;
