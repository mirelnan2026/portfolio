import { describe, expect, it } from "vitest";
import {
  answerSources,
  returnedSources,
  type SourceCatalog,
  type ToolOutput,
} from "./answer-sources";

// Fictitious records, shaped as the repositories and the tools return them.
const catalog: SourceCatalog = {
  experiences: [
    {
      slug: "jwp-connatix",
      company: "JWP Connatix",
      role: "Senior Frontend Engineer (Angular, React)",
    },
    {
      slug: "sware",
      company: "Sware",
      role: "Frontend Engineer (Angular)",
    },
    {
      slug: "ringier",
      company: "Ringier AG",
      role: "Full Stack Developer (Node.js, React)",
    },
    {
      slug: "cn-group",
      company: "CN Group CZ s.r.o. (now Ciklum)",
      role: "Full Stack Developer (Node.js, Angular)",
    },
    {
      slug: "incorom",
      company: "INCOROM",
      role: "Full Stack Developer (PHP, jQuery)",
    },
  ],
  skills: [
    { slug: "angular", name: "Angular" },
    { slug: "angularjs", name: "AngularJS" },
    { slug: "react", name: "React" },
    { slug: "nodejs", name: "Node.js" },
    { slug: "go", name: "Go" },
    { slug: "spec-driven-development", name: "Spec-Driven Development" },
    { slug: "php", name: "PHP" },
    { slug: "angular-material", name: "Angular Material" },
    { slug: "ngrx", name: "NgRx" },
    { slug: "ngxs", name: "NGXS" },
  ],
  caseStudies: [
    { slug: "dark-launch-behind-flag", title: "Shipping a product nobody could see" },
    { slug: "upgrade-sequencing", title: "Sequencing two risky upgrades" },
  ],
};

const summaries = catalog.experiences.map(({ slug, company, role }) => ({
  slug,
  company,
  role,
  period: { start: "2020-01", end: "2021-01" },
  status: "ended",
}));
const skillList = catalog.skills.map(({ slug, name }) => ({
  slug,
  name,
  category: "Frameworks",
  tenure: "3 years",
}));

const listExperiences: ToolOutput = { name: "list_experiences", data: summaries };
const listSkills: ToolOutput = { name: "list_skills", data: skillList };
const sources = (answer: string, outputs: ToolOutput[]) => answerSources(answer, outputs, catalog);

describe("answerSources, roles", () => {
  it("gives a chip to a role the tools returned and the answer names, not to every role in the list", () => {
    expect(sources("Mirel worked at JWP Connatix until October 2026.", [listExperiences])).toEqual([
      "experience:jwp-connatix",
    ]);
  });

  it("gives nothing for a role the answer names but no tool returned in this turn: a name is not evidence", () => {
    expect(sources("Mirel worked at Sware.", [listSkills])).toEqual([]);
  });

  it("recognises a company by its short name, as answers write it", () => {
    const answer = "Before that he worked at Ringier, and earlier at CN Group.";
    expect(sources(answer, [listExperiences])).toEqual([
      "experience:ringier",
      "experience:cn-group",
    ]);
  });

  it("takes a role from a search hit, which carries only its slug", () => {
    const hit = {
      kind: "highlight",
      experienceSlug: "sware",
      ownership: "owned",
      text: "Built it.",
      sourceSlug: "cv",
    };
    expect(sources("At Sware, Mirel built it.", [{ name: "search_cv", data: [hit] }])).toEqual([
      "experience:sware",
    ]);
  });

  it("takes a role read in full", () => {
    const experience = { ...summaries[1], highlights: [], skills: [], phases: [] };
    expect(
      sources("At Sware he worked on Angular.", [{ name: "get_experience", data: experience }]),
    ).toEqual(["experience:sware"]);
  });

  it("matches whole words, so a company inside another word is not named", () => {
    expect(sources("The software was shipped.", [listExperiences])).toEqual([]);
    expect(sources("The swarecom team shipped it.", [listExperiences])).toEqual([]);
  });

  it("recognises a company written in another case", () => {
    // Preview pass, 2026-12-01 (A8), word for word: "Incorom" for INCOROM lost its chip.
    const answer =
      "Yes, Mirel used PHP. At Ringier, he contributed to developing web applications with Node.js, React and PHP " +
      "(Laravel). At Incorom, he contributed to developing web applications with PHP (Laravel), JavaScript and AJAX.";
    const hits = ["ringier", "incorom"].map((experienceSlug) => ({
      kind: "skill",
      experienceSlug,
      skill: "PHP",
      category: "backend",
      sourceSlug: "cv",
    }));
    expect(sources(answer, [{ name: "search_cv", data: hits }])).toEqual([
      "skill:php",
      "experience:ringier",
      "experience:incorom",
    ]);
  });
});

describe("answerSources, skills", () => {
  /** A role read in full, as `get_experience` returns it: its skills are references by slug. */
  const swareRead = (skills: unknown): ToolOutput => ({
    name: "get_experience",
    data: { ...summaries[1], highlights: [], phases: [], skills },
  });
  const usage = (skillSlug: string) => ({
    skillSlug,
    phaseSlug: null,
    contextNote: null,
    sourceSlug: "cv",
  });

  it("takes the skills of a role read in full, when the answer names them", () => {
    // Preview pass, 2026-12-01 (A7), word for word: the role was read, its skills got no chip.
    const answer =
      "Mirel worked at Sware as a Frontend Engineer (Angular) on a remote contract, from September 2020 to February " +
      "2023. He contributed to building web applications in Angular 12+ with Angular Material and Syncfusion " +
      "component libraries. He also implemented reactive state management with NgRx and NGXS, and built reusable " +
      "component libraries and responsive layouts, as one member of the team.";
    const read = swareRead(["angular", "angular-material", "ngrx", "ngxs"].map(usage));
    // Four at most: NGXS, named last, is left out.
    expect(sources(answer, [read])).toEqual([
      "experience:sware",
      "skill:angular",
      "skill:angular-material",
      "skill:ngrx",
    ]);
  });

  it("gives no chip to a skill of the role the answer does not name, or one it names outside the role", () => {
    const read = swareRead([usage("angular"), usage("ngrx")]);
    expect(sources("At Sware he worked with Angular, and later with React.", [read])).toEqual([
      "experience:sware",
      "skill:angular",
    ]);
  });

  it("keeps the role's chip when its skills come in an unexpected shape", () => {
    expect(sources("At Sware he worked with Angular.", [swareRead("angular")])).toEqual([
      "experience:sware",
    ]);
    expect(
      sources("At Sware he worked with Angular.", [swareRead([null, { skillSlug: 3 }])]),
    ).toEqual(["experience:sware"]);
  });

  it("gives a chip to a listed skill the answer names, in the order the answer names things", () => {
    const answer = "Mirel used React at Ringier and Angular at JWP Connatix.";
    expect(sources(answer, [listExperiences, listSkills])).toEqual([
      "skill:react",
      "experience:ringier",
      "skill:angular",
      "experience:jwp-connatix",
    ]);
  });

  it("tells Angular from AngularJS, and finds a name with a dot in it", () => {
    expect(sources("He used AngularJS and Node.js.", [listSkills])).toEqual([
      "skill:angularjs",
      "skill:nodejs",
    ]);
  });

  it("reads a skill name with its case: the verb 'go' is not the language", () => {
    expect(sources("Feel free to go deeper into any role.", [listSkills])).toEqual([]);
  });

  // Written by the model on 2026-11-29: a skill of several words, in lower case.
  it("ignores the case of a name of several words, which cannot be an ordinary word", () => {
    expect(sources("He has used spec-driven development for over a year.", [listSkills])).toEqual([
      "skill:spec-driven-development",
    ]);
  });

  it("takes a skill from a search hit by its name", () => {
    const hit = {
      kind: "skill",
      experienceSlug: "sware",
      skill: "Angular",
      category: "Frameworks",
      sourceSlug: "cv",
    };
    expect(sources("He used Angular there.", [{ name: "search_cv", data: [hit] }])).toEqual([
      "skill:angular",
    ]);
  });
});

describe("answerSources, related skills", () => {
  const related = (similarSkills: unknown): ToolOutput => ({
    name: "search_cv",
    data: [{ kind: "related", technology: "Vue.js", similarSkills }],
  });

  it("gives a chip to each similar skill the answer names, in the order it names them", () => {
    const answer = "Vue.js is not in the CV. He has used React and Angular, similar technologies.";
    expect(sources(answer, [related(["React", "Angular"])])).toEqual([
      "skill:react",
      "skill:angular",
    ]);
  });

  it("gives no chip to a similar skill the answer leaves out", () => {
    expect(sources("Vue.js is not in the CV.", [related(["React", "Angular"])])).toEqual([]);
  });

  it("reads only names from the similar skills, whatever else the list holds", () => {
    const answer = "Vue.js is not in the CV. He has used React, a similar technology.";
    expect(sources(answer, [related(["React", 7, null, { name: "Angular" }])])).toEqual([
      "skill:react",
    ]);
    expect(sources(answer, [related("React")])).toEqual([]);
  });
});

describe("answerSources, case studies and the working method", () => {
  it("gives a chip to a case study read in full, even when the answer does not repeat its title", () => {
    const study = { slug: "dark-launch-behind-flag", title: "Shipping a product nobody could see" };
    expect(
      sources("It was shipped behind a feature flag.", [{ name: "get_case_study", data: study }]),
    ).toEqual(["case-study:dark-launch-behind-flag"]);
  });

  it("gives a chip to a listed case study only when the answer names its title", () => {
    const listed = catalog.caseStudies.map((study) => ({ ...study, context: "…" }));
    const answer = 'One case study, "Sequencing two risky upgrades", covers it.';
    expect(sources(answer, [{ name: "list_case_studies", data: listed }])).toEqual([
      "case-study:upgrade-sequencing",
    ]);
  });

  it("gives the working method a chip when its steps were read", () => {
    const steps = [{ slug: "specify", title: "Specify", body: "…", sourceSlug: "jwx-brief" }];
    expect(sources("He writes the spec first.", [{ name: "get_workflow", data: steps }])).toEqual([
      "workflow",
    ]);
    expect(sources("He writes the spec first.", [{ name: "get_workflow", data: [] }])).toEqual([]);
  });

  it("puts records read in full after the ones the answer names", () => {
    const study = { slug: "dark-launch-behind-flag", title: "Shipping a product nobody could see" };
    const answer = "At JWP Connatix the team shipped it behind a flag.";
    expect(sources(answer, [{ name: "get_case_study", data: study }, listExperiences])).toEqual([
      "experience:jwp-connatix",
      "case-study:dark-launch-behind-flag",
    ]);
  });
});

describe("answerSources, limits", () => {
  it("names each record once, at most four", () => {
    const answer = "Angular, React, Node.js and Go, then Angular again, at JWP Connatix.";
    expect(sources(answer, [listSkills, listExperiences])).toEqual([
      "skill:angular",
      "skill:react",
      "skill:nodejs",
      "skill:go",
    ]);
  });

  it("gives no chip for the profile: the page has no profile section", () => {
    const profile = { name: "Mirel Nan", availability: "Open to remote or hybrid" };
    expect(
      sources("He is open to remote or hybrid roles.", [{ name: "get_profile", data: profile }]),
    ).toEqual([]);
  });

  it("ignores a tool it does not know and data of an unexpected shape", () => {
    expect(
      sources("Mirel worked at Sware.", [
        { name: "not_a_tool", data: summaries },
        { name: "list_experiences", data: { not: "a list" } },
        { name: "get_experience", data: null },
      ]),
    ).toEqual([]);
  });

  it("gives nothing for an answer that names nothing, such as the confidentiality line", () => {
    const refusal =
      "That's covered by a confidentiality agreement, so I can describe the shape of the problem instead.";
    expect(sources(refusal, [listExperiences, listSkills])).toEqual([]);
  });
});

describe("returnedSources", () => {
  const returned = (outputs: ToolOutput[]) => returnedSources(outputs, catalog);

  it("gives every record a tool returned, with no answer to match", () => {
    expect(returned([listExperiences])).toEqual(
      catalog.experiences.map(({ slug }) => `experience:${slug}`),
    );
  });

  it("gives a role read in full and the skills that came back with it", () => {
    const role = {
      slug: "sware",
      company: "Sware",
      skills: [{ skillSlug: "ngxs" }, { skillSlug: "angular" }],
    };
    expect(returned([{ name: "get_experience", data: role }])).toEqual([
      "experience:sware",
      "skill:angular",
      "skill:ngxs",
    ]);
  });

  it("gives a search's roles and skills, the similar skills of a technology the CV lacks included", () => {
    const hits = [
      { kind: "highlight", experienceSlug: "ringier" },
      { kind: "skill", skill: "React" },
      { kind: "related", technology: "Vue.js", similarSkills: ["Angular", "React"] },
    ];
    expect(returned([{ name: "search_cv", data: hits }])).toEqual([
      "experience:ringier",
      "skill:angular",
      "skill:react",
    ]);
  });

  it("orders roles, then skills, then case studies, then the working method, each once", () => {
    const study = { slug: "upgrade-sequencing", title: "Sequencing two risky upgrades" };
    const steps = [{ slug: "specify", title: "Specify", body: "…", sourceSlug: "jwx-brief" }];
    expect(
      returned([
        { name: "get_workflow", data: steps },
        { name: "get_case_study", data: study },
        { name: "list_skills", data: skillList.slice(0, 2) },
        { name: "get_experience", data: { slug: "incorom", skills: [{ skillSlug: "angular" }] } },
      ]),
    ).toEqual([
      "experience:incorom",
      "skill:angular",
      "skill:angularjs",
      "case-study:upgrade-sequencing",
      "workflow",
    ]);
  });

  it("gives nothing for the profile, an unknown record or data of an unexpected shape", () => {
    expect(
      returned([
        { name: "get_profile", data: { name: "Mirel Nan" } },
        { name: "list_experiences", data: [{ slug: "not-a-role" }] },
        { name: "search_cv", data: { not: "a list" } },
        { name: "not_a_tool", data: summaries },
      ]),
    ).toEqual([]);
  });
});
