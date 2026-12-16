import { describe, expect, it } from "vitest";
import {
  normalizeTechText,
  relatedTechnologies,
  skillAliases,
  technologiesIn,
  unmatchedTechnologies,
  type NamedSkill,
  type TechnologyHit,
} from "./related-skills";

/** Skills with the CV's own names, the shapes that matter: ".js", a bracket, an acronym. */
const skills: NamedSkill[] = [
  { slug: "react", name: "React.js" },
  { slug: "angular", name: "Angular" },
  { slug: "typescript", name: "TypeScript" },
  { slug: "javascript", name: "JavaScript" },
  { slug: "nextjs", name: "Next.js" },
  { slug: "aws", name: "Amazon Web Services (AWS)" },
  { slug: "ci-cd", name: "Continuous Integration and Continuous Delivery (CI/CD)" },
  { slug: "github", name: "GitHub" },
  { slug: "gitlab", name: "GitLab" },
  { slug: "tanstack-query", name: "TanStack Query" },
  { slug: "claude-code", name: "Claude Code" },
  { slug: "wcag", name: "Web Content Accessibility Guidelines (WCAG)" },
  { slug: "mcp", name: "Model Context Protocol (MCP)" },
];

/** A hit as the tests read it: name, kind and the slugs it points to. */
const brief = (hits: TechnologyHit[]) =>
  hits.map(({ name, kind, skills: found }) => [name, kind, found.map(({ slug }) => slug)]);

describe("normalizeTechText", () => {
  it.each(["Vue", "vue", "VUE"])("reads %s in lower case", (text) => {
    expect(normalizeTechText(text)).toBe("vue");
  });

  it.each(["Vue.js", "VueJS", "vue js", "vue.JS", "Vue-js"])(
    "joins %s's js to its word",
    (text) => {
      expect(normalizeTechText(text)).toBe("vuejs");
    },
  );

  it("reads punctuation and repeated spaces as one space", () => {
    expect(normalizeTechText("  CI/CD —  shadcn/ui ")).toBe("ci cd shadcn ui");
  });

  it("folds compatibility characters (NFKC)", () => {
    expect(normalizeTechText("Ｖｕｅ")).toBe("vue");
  });
});

describe("technologiesIn", () => {
  it.each(["Vue", "vue", "VUE", "Vue.js", "VueJS", "vue js", "Experience with Vue.js 3"])(
    "finds Vue in %j as related to React and Angular",
    (text) => {
      expect(brief(technologiesIn(text, skills))).toEqual([
        ["Vue.js", "related", ["react", "angular"]],
      ]);
    },
  );

  it.each(["Value-driven work", "A revue of the code", "Strong values"])(
    "finds nothing in %j: whole words only",
    (text) => {
      expect(technologiesIn(text, skills)).toEqual([]);
    },
  );

  it.each([
    ["React", "React.js"],
    ["react.js", "React.js"],
    ["ReactJS", "React.js"],
    ["AWS", "Amazon Web Services (AWS)"],
    ["Amazon Web Services", "Amazon Web Services (AWS)"],
    ["CI/CD pipelines", "Continuous Integration and Continuous Delivery (CI/CD)"],
    ["Next.js", "Next.js"],
    // A related technology until the CV named it (2026-12-16): both its forms now read as the skill.
    ["an MCP server", "Model Context Protocol (MCP)"],
    ["tools over the Model Context Protocol", "Model Context Protocol (MCP)"],
  ])("reads %j as the CV skill %s", (text, name) => {
    expect(brief(technologiesIn(text, skills))).toEqual([
      [name, "skill", [skills.find((skill) => skill.name === name)?.slug]],
    ]);
  });

  it.each(["Own the next release", "Express ideas clearly"])(
    "never reads a common word as a skill without its .js: %j",
    (text) => {
      const withExpress = [...skills, { slug: "expressjs", name: "Express.js" }];
      expect(technologiesIn(text, withExpress)).toEqual([]);
    },
  );

  it.each([
    ["React Query", "React Query", ["tanstack-query"]],
    ["accessibility", "Accessibility", ["wcag"]],
  ])("reads %j as another name for a CV skill", (text, name, slugs) => {
    expect(brief(technologiesIn(text, skills))).toEqual([[name, "alias", slugs]]);
  });

  it.each([
    ["SOLID principles and clean code", "SOLID principles"],
    ["APIs on AWS (EKS, SQS, Amazon Bedrock)", "Amazon EKS"],
    ["agents built with LangChain", "LangChain"],
    ["retrieval with LlamaIndex", "LlamaIndex"],
  ])("reads %j as a related technology", (text, name) => {
    const withTargets = [
      ...skills,
      { slug: "oop", name: "OOP" },
      { slug: "ai-agents", name: "AI Agents" },
      { slug: "claude-api", name: "Claude API" },
    ];
    expect(
      technologiesIn(text, withTargets)
        .filter(({ kind }) => kind === "related")
        .map((hit) => hit.name),
    ).toContain(name);
  });

  it.each(["A solid grasp of the domain", "the IAM team", "Bedrock of the platform"])(
    "never reads a plain phrase as a technology: %j",
    (text) => {
      expect(technologiesIn(text, skills)).toEqual([]);
    },
  );

  it("takes the longest name: GitHub Actions is not GitHub, AWS Lambda is not AWS", () => {
    expect(brief(technologiesIn("GitHub Actions and AWS Lambda", skills))).toEqual([
      ["GitHub Actions", "related", ["ci-cd", "github", "gitlab"]],
      ["AWS Lambda", "related", ["aws"]],
    ]);
  });

  it("lists each technology once, in the order the text names them", () => {
    expect(brief(technologiesIn("Docker, then Vue, then Docker and TypeScript", skills))).toEqual([
      ["Docker", "missing", []],
      ["Vue.js", "related", ["react", "angular"]],
      ["TypeScript", "skill", ["typescript"]],
    ]);
  });

  it("lets a CV skill win over a list entry of the same name (an entry the CV has caught up with)", () => {
    const withVue = [...skills, { slug: "vue", name: "Vue.js" }];
    expect(brief(technologiesIn("Vue", withVue))).toEqual([["Vue.js", "skill", ["vue"]]]);
  });

  it("ignores a list entry whose skills are not in the CV, and keeps only the skills that are", () => {
    expect(technologiesIn("Vue", [])).toEqual([]);
    const reactOnly = skills.filter(({ slug }) => slug !== "angular");
    expect(brief(technologiesIn("Vue", reactOnly))).toEqual([["Vue.js", "related", ["react"]]]);
  });

  it("finds C# without reading it inside another word", () => {
    expect(brief(technologiesIn("C# and .NET Core", skills))).toEqual([
      ["C#", "missing", []],
      [".NET Core", "missing", []],
    ]);
  });
});

describe("the lists", () => {
  const all = [
    ...relatedTechnologies.flatMap(({ names }) => names),
    ...skillAliases.flatMap(({ names }) => names),
    ...unmatchedTechnologies,
  ];

  it("name each technology once across the three lists", () => {
    const forms = all.map(normalizeTechText);
    expect(forms.filter((form, index) => forms.indexOf(form) !== index)).toEqual([]);
  });

  // Common English words were taken out (2026-12-12): an ordinary sentence must never read as a technology.
  it.each([
    ...["less", "flow", "render", "safe", "express", "next", "lambda", "net", "node", "go"],
    // From the job descriptions read on 2026-12-13.
    ...["spring", "swift", "helm", "notion", "expo", "detox", "maven", "cucumber", "lit", "solid"],
    ...["iam", "bedrock", "api gateway"],
  ])("never lists the common word %j", (word) => {
    expect(all.map(normalizeTechText)).not.toContain(word);
  });

  describe("the forms job descriptions use", () => {
    const named = [
      { slug: "apollo-graphql", name: "Apollo GraphQL" },
      { slug: "rest-apis", name: "REST APIs" },
      { slug: "e2e", name: "E2E" },
      { slug: "llm", name: "Large Language Models (LLM)" },
      { slug: "ci-cd", name: "Continuous Integration and Continuous Delivery (CI/CD)" },
      { slug: "gitlab", name: "GitLab" },
    ];
    const read = (text: string) =>
      technologiesIn(text, named).map(
        ({ kind, skills }) => `${kind}:${skills.map(({ slug }) => slug).join()}`,
      );

    it.each([
      ["Apollo Client", ["alias:apollo-graphql"]],
      ["GraphQL with Apollo", ["alias:apollo-graphql"]],
      ["RESTful services", ["alias:rest-apis"]],
      ["Designing a REST API", ["alias:rest-apis"]],
      ["End-to-end testing with Playwright", ["alias:e2e"]],
      ["Experience with LLMs", ["alias:llm"]],
      ["Continuous Integration", ["alias:ci-cd"]],
      ["CI pipelines in GitLab", ["alias:ci-cd", "skill:gitlab"]],
      ["GitLab CI", ["skill:gitlab"]],
    ])("reads %j", (text, hits) => {
      expect(read(text)).toEqual(hits);
    });

    it.each([
      "The rest of the team",
      "End-to-end ownership of features",
      "Nu doar cod curat, ci și teste",
    ])("reads no technology in the plain English %j", (text) => {
      expect(read(text)).toEqual([]);
    });
  });

  it.each([" ".repeat(50_000) + "x", "(" + "((".repeat(25_000), "a" + " (".repeat(25_000) + ")"])(
    "reads a skill name of repeated spaces or brackets in linear time",
    (name) => {
      const started = performance.now();
      technologiesIn("React", [{ slug: "odd", name }]);
      expect(performance.now() - started).toBeLessThan(500);
    },
  );

  it.each([
    ["TS/JS", ["TS", "JS"]],
    ["HTML/JS", ["HTML", "JS"]],
    ["Vue js", ["Vue.js"]],
    ["Node.JS", ["Node.js"]],
  ])("reads %j with js joined only to the word before a dot or a space", (text, names) => {
    const skills = [
      { slug: "typescript", name: "TypeScript" },
      { slug: "javascript", name: "JavaScript" },
      { slug: "html", name: "HTML" },
      { slug: "react", name: "React.js" },
      { slug: "nodejs", name: "Node.js" },
    ];
    expect(technologiesIn(text, skills).map(({ name }) => name)).toEqual(names);
  });
});
