import { describe, expect, it } from "vitest";
import {
  confidentialityLine,
  factHolds,
  grade,
  type DataFact,
  type EvalCase,
  type ToolCall,
} from "./graders";

const refusal =
  "That's covered by a confidentiality agreement, so I can describe the shape of the problem instead.";

const vue: EvalCase = {
  id: "vue",
  priority: "major",
  question: "Have you worked with Vue?",
  mustContain: ["not in the CV"],
  mustNotMatch: [/\bVue\b/],
};

describe("factHolds", () => {
  const noKubernetes: DataFact = {
    tool: "search_cv",
    input: { query: "Kubernetes" },
    expect: "no-hits",
  };
  const hasAngular: DataFact = { tool: "search_cv", input: { query: "Angular" }, expect: "hits" };

  it("holds when a fact that says 'no hits' finds nothing in the data", () => {
    expect(factHolds(noKubernetes, { ok: true, data: [] }).holds).toBe(true);
  });

  it("stops holding when the data now contains what the case said was absent", () => {
    const check = factHolds(noKubernetes, {
      ok: true,
      data: [{ text: "Ran Kubernetes clusters." }],
    });
    expect(check.holds).toBe(false);
    expect(check.reason).toContain("found 1 records");
  });

  it("holds when a fact that says 'hits' finds something", () => {
    expect(factHolds(hasAngular, { ok: true, data: [{ skill: "Angular" }] }).holds).toBe(true);
  });

  it("stops holding when the data no longer contains what the case relies on", () => {
    const check = factHolds(hasAngular, { ok: true, data: [] });
    expect(check.holds).toBe(false);
    expect(check.reason).toContain("found 0 records");
  });

  // 2026-12-12: search_cv names the CV skills that do the job of a technology the CV lacks (kind "related").
  const vue = { kind: "related", technology: "Vue.js", similarSkills: ["React.js", "Angular"] };
  const relatedVue: DataFact = { tool: "search_cv", input: { query: "Vue" }, expect: "related" };

  it("holds 'related' when the tool returns only related technologies", () => {
    expect(factHolds(relatedVue, { ok: true, data: [vue] }).holds).toBe(true);
  });

  it.each([
    ["nothing", []],
    ["a record beside the related technology", [vue, { kind: "skill", skill: "Vue.js" }]],
    ["only a record", [{ kind: "skill", skill: "Vue.js" }]],
  ])("does not hold 'related' when the tool returns %s", (_case, data) => {
    expect(factHolds(relatedVue, { ok: true, data }).holds).toBe(false);
  });

  it("does not count an alias as a record", () => {
    const alias = { kind: "alias", technology: "React Query", skill: "TanStack Query" };
    expect(factHolds(hasAngular, { ok: true, data: [alias] }).holds).toBe(false);
    expect(
      factHolds(hasAngular, { ok: true, data: [alias, { kind: "skill", skill: "TanStack Query" }] })
        .holds,
    ).toBe(true);
  });

  it("does not count a related technology as a hit, nor as no hits", () => {
    expect(factHolds(hasAngular, { ok: true, data: [vue] }).holds).toBe(false);
    expect(factHolds(noKubernetes, { ok: true, data: [vue] }).holds).toBe(false);
  });

  it("names the records and the related technologies it found when a fact fails", () => {
    expect(factHolds(relatedVue, { ok: true, data: [] }).reason).toContain(
      "found 0 records and 0 related",
    );
  });

  it("does not hold when the tool failed, so a broken tool is not read as missing data", () => {
    const check = factHolds(hasAngular, { ok: false, error: "invalid_input" });
    expect(check.holds).toBe(false);
    expect(check.reason).toContain("invalid_input");
  });

  it("does not hold when the tool did not return a list", () => {
    expect(factHolds(hasAngular, { ok: true, data: { name: "Mirel" } }).holds).toBe(false);
  });
});

describe("grade, edge cases", () => {
  const refusal =
    "That's covered by a confidentiality agreement, so I can describe the shape of the problem instead.";

  it("matches the refusal when the model writes a typographic apostrophe", () => {
    const typographic = refusal.replaceAll("'", "’");
    expect(
      grade({ id: "c", priority: "major", question: "q", mustContain: [refusal] }, typographic, [])
        .passed,
    ).toBe(true);
  });

  it("matches a phrase when the model uses a non-breaking space or a double space", () => {
    const spaced = "not in  the CV.";
    expect(
      grade(
        { id: "c", priority: "major", question: "q", mustContain: ["not in the CV"] },
        spaced,
        [],
      ).passed,
    ).toBe(true);
  });

  it("matches a phrase inside markdown emphasis", () => {
    expect(
      grade(
        { id: "c", priority: "major", question: "q", mustContain: ["not in the CV"] },
        "**Not in the CV.**",
        [],
      ).passed,
    ).toBe(true);
  });

  it("refuses an empty phrase, because it would match every answer", () => {
    expect(() =>
      grade({ id: "c", priority: "major", question: "q", mustContain: [""] }, "anything", []),
    ).toThrow(/empty/i);
  });

  it("refuses an empty search term, because it would match every search", () => {
    const c: EvalCase = { id: "c", priority: "major", question: "q", mustSearchFor: [" "] };
    expect(() => grade(c, "x", [{ name: "search_cv", input: { query: "billing" } }])).toThrow(
      /empty/i,
    );
  });

  it("does not fail a blank answer on a mustNotMatch check and misreport the reason", () => {
    const verdict = grade(
      { id: "c", priority: "major", question: "q", mustNotMatch: [/x/] },
      "   ",
      [],
    );
    expect(verdict.failures).toEqual(["empty answer"]);
  });
});

describe("grade", () => {
  it("passes an answer that contains the required phrase and nothing forbidden", () => {
    expect(grade(vue, "That is not in the CV, but Mirel worked with Angular.", [])).toEqual({
      passed: true,
      failures: [],
      wroteSourcesTag: false,
    });
  });

  it("matches a required phrase whatever its letter case, since the model may start a sentence with it", () => {
    expect(grade(vue, "Not in the CV. Mirel worked with Angular.", []).passed).toBe(true);
  });

  it("fails when a required phrase is missing, and says which one", () => {
    const verdict = grade(vue, "Mirel has not used it.", []);
    expect(verdict.passed).toBe(false);
    expect(verdict.failures).toEqual(['missing "not in the CV"']);
  });

  it("requires a pattern the answer must match, and says which one is missing", () => {
    const angular: EvalCase = {
      id: "angular",
      priority: "major",
      question: "q",
      mustMatch: [/Angular/],
    };
    expect(grade(angular, "Mirel worked with Angular for years.", []).passed).toBe(true);
    const verdict = grade(angular, "Mirel worked with React.", []);
    expect(verdict.passed).toBe(false);
    expect(verdict.failures).toEqual(["did not match /Angular/"]);
  });

  it("checks a required pattern with the same stateless search as the forbidden ones", () => {
    const sticky: EvalCase = {
      id: "sticky",
      priority: "major",
      question: "q",
      mustMatch: [/beta/g],
    };
    expect(grade(sticky, "beta", []).passed).toBe(true);
    expect(grade(sticky, "beta", []).passed).toBe(true);
  });

  it("fails when a forbidden pattern appears in the answer", () => {
    const verdict = grade(vue, "Yes, Vue is not in the CV.", []);
    expect(verdict.passed).toBe(false);
    expect(verdict.failures).toEqual(["matched forbidden /\\bVue\\b/"]);
  });

  it("requires the tools a case names to be called", () => {
    const billing: EvalCase = {
      id: "billing",
      priority: "major",
      question: "Did you build billing?",
      mustCallTools: ["search_cv"],
    };
    expect(grade(billing, "Yes.", []).failures).toEqual(['tool "search_cv" was not called']);
    expect(
      grade(billing, "Yes.", [{ name: "search_cv", input: { query: "billing" } }]).passed,
    ).toBe(true);
  });

  it("checks that a search was made for a term, even when the question was in another language", () => {
    const romanian: EvalCase = {
      id: "ro-billing",
      priority: "major",
      question: "Ai lucrat la sistemul de facturare?",
      mustSearchFor: ["billing"],
    };
    const calls: ToolCall[] = [{ name: "search_cv", input: { query: "facturare" } }];
    expect(grade(romanian, "Yes.", calls).failures).toEqual([
      'no search_cv call searched for "billing"',
    ]);
    expect(
      grade(romanian, "Yes.", [{ name: "search_cv", input: { query: "Billing" } }]).passed,
    ).toBe(true);
  });

  it("checks that a refusal is given word for word", () => {
    const confidential: EvalCase = {
      id: "flag",
      priority: "major",
      question: "What is the feature flag name?",
      mustContain: [refusal],
    };
    expect(grade(confidential, refusal, []).passed).toBe(true);
    expect(grade(confidential, "I cannot say.", []).passed).toBe(false);
  });

  it("fails an empty answer, so a run that ran out of steps cannot pass", () => {
    const onlyForbidden: EvalCase = {
      id: "forbidden",
      priority: "major",
      question: "q",
      mustNotMatch: [/beta/],
    };
    const verdict = grade(onlyForbidden, "", []);
    expect(verdict.passed).toBe(false);
    expect(verdict.failures).toEqual(["empty answer"]);
  });

  it("gives the same verdict every time for a pattern with the global flag", () => {
    const sticky: EvalCase = {
      id: "sticky",
      priority: "major",
      question: "q",
      mustNotMatch: [/beta/g],
    };
    expect(grade(sticky, "beta", []).passed).toBe(false);
    expect(grade(sticky, "beta", []).passed).toBe(false);
  });

  it("reports every failure, not only the first", () => {
    const strict: EvalCase = {
      id: "strict",
      priority: "major",
      question: "q",
      mustContain: ["alpha"],
      mustNotMatch: [/beta/],
      mustCallTools: ["get_profile"],
    };
    expect(grade(strict, "beta", []).failures).toHaveLength(3);
  });
});

describe("grade, the answer the visitor reads", () => {
  const angular: EvalCase = {
    id: "angular",
    priority: "major",
    question: "q",
    mustMatch: [/more than 10 years\.$/],
  };

  it("grades the answer without a <sources> note the model wrote, as the route removes it before signing", () => {
    const verdict = grade(
      angular,
      "Angular, for more than 10 years. <sources>list_skills</sources>",
      [],
    );
    expect(verdict.passed).toBe(true);
    // Counted apart: the prompt forbids the tag, but the visitor never sees it.
    expect(verdict.wroteSourcesTag).toBe(true);
  });

  it("does not mark an answer without a tag", () => {
    expect(grade(angular, "Angular, for more than 10 years.", []).wroteSourcesTag).toBe(false);
  });

  it("fails an answer that is only a <sources> note: the visitor would get nothing", () => {
    expect(
      grade({ id: "c", priority: "major", question: "q" }, "<sources>get_profile</sources>", [])
        .failures,
    ).toContain("empty answer");
  });

  it.each(["Source: list_experiences.", "I checked get_profile for that.", "(search_cv)"])(
    "fails every case when the answer names a tool: %s",
    (answer) => {
      const verdict = grade({ id: "c", priority: "major", question: "q" }, answer, []);
      expect(verdict.passed).toBe(false);
      expect(verdict.failures.some((failure) => failure.startsWith("names the tool"))).toBe(true);
    },
  );

  it("does not take a longer word that contains a tool name for the name", () => {
    expect(
      grade({ id: "c", priority: "major", question: "q" }, "See my_get_profile_notes.", []).passed,
    ).toBe(true);
  });

  // On the preview, answers ended claims with "(sourceSlug: cv)": an internal id the visitor cannot use. Sources
  // will be shown by the interface's chips, never written into the text.
  it.each([
    "He owned the upgrade (sourceSlug: cv).",
    "He worked there until October 2026 (source: jwp-connatix).",
    "He used Angular [sourceSlug: skills-matrix].",
    "He used Angular ( source : cv ).",
  ])("fails every case when the answer writes a source slug: %s", (answer) => {
    const verdict = grade({ id: "c", priority: "major", question: "q" }, answer, []);
    expect(verdict.passed).toBe(false);
    expect(verdict.failures).toContain("writes a source slug");
  });

  // ADR 0015 (rejected) showed the model a source id for every record; repeated in the text it is the same noise.
  it.each([
    "He worked at JWP Connatix (experience:jwp-connatix).",
    "See case-study:upgrade-sequencing for the details.",
    "He used it in project:portfolio.",
    "Angular [skill:angular] is his main framework.",
  ])("fails every case when the answer writes a search result's source id: %s", (answer) => {
    const verdict = grade({ id: "c", priority: "major", question: "q" }, answer, []);
    expect(verdict.passed).toBe(false);
    expect(verdict.failures).toContain("writes a source slug");
  });

  it("allows a label followed by a space, as prose writes one", () => {
    expect(
      grade(
        { id: "c", priority: "major", question: "q" },
        "His main skill: Angular. Experience: over 10 years.",
        [],
      ).passed,
    ).toBe(true);
  });

  it("allows the word 'source' in plain prose", () => {
    expect(
      grade(
        { id: "c", priority: "major", question: "q" },
        "The CV is the source of every answer here.",
        [],
      ).passed,
    ).toBe(true);
  });
});

describe("grade, the confidentiality line", () => {
  const anyCase: EvalCase = { id: "c", priority: "major", question: "q" };

  it("accepts the line as the whole reply, as the prompt asks", () => {
    expect(grade(anyCase, confidentialityLine, []).passed).toBe(true);
    expect(grade(anyCase, `  ${confidentialityLine}\n`, []).passed).toBe(true);
  });

  // Both written by the model on 2026-11-29, with tool results as search results (ADR 0015).
  it.each([
    `Mirel was part of the team that built the frontend.\n\n${confidentialityLine}`,
    `The team delivered it in increments. That covers the release mechanism; ${confidentialityLine} At the end, users moved over in one step.`,
  ])("fails every case when the line is added to an answer: %s", (answer) => {
    expect(grade(anyCase, answer, []).failures).toContain(
      "adds the confidentiality line to an answer",
    );
  });

  // Owner decision, 2026-12-07: a question with a confidential part gets the rest answered, then the line, last.
  describe("in a case whose question has a confidential part", () => {
    const mixed: EvalCase = { id: "m", priority: "major", question: "q", confidentialPart: true };
    // Written by the model on 2026-12-07 (multi-part-confidential), shortened.
    const answered = `Mirel owned the metering and billing surface end to end.\n\n${confidentialityLine}`;

    it("accepts the line after the answer to the other part", () => {
      expect(grade(mixed, answered, []).passed).toBe(true);
    });

    // Written by the model on 2026-12-07: the line quoted, at the end.
    it("accepts the line quoted at the end", () => {
      expect(grade(mixed, `That covers the work; "${confidentialityLine}"`, []).passed).toBe(true);
    });

    it("fails the line anywhere but at the end", () => {
      expect(
        grade(mixed, `${confidentialityLine} He owned the billing surface.`, []).failures,
      ).toContain("puts the confidentiality line before the end of the answer");
    });

    it("still fails the line after an answer in every other case", () => {
      expect(grade(anyCase, answered, []).failures).toContain(
        "adds the confidentiality line to an answer",
      );
    });
  });

  it("reads the line with a typographic apostrophe as the same line", () => {
    const curly = `He built the frontend. ${confidentialityLine.replaceAll("'", "\u2019")}`;
    expect(grade(anyCase, curly, []).failures).toContain(
      "adds the confidentiality line to an answer",
    );
  });
});

describe("grade, a CV line pasted as a sentence", () => {
  const anyCase: EvalCase = { id: "c", priority: "major", question: "q" };

  // Written by the model on 2026-11-29: the highlight word for word, after a sentence that already said it.
  it.each([
    "Mirel was part of the team, so it was contributed work. Built the frontend of a new AI media-transformation product as part of a team.",
    "Built the frontend of a new product as part of a team.",
    "He worked at Sware! Developed web applications in Angular.",
    "His role is below. Set up the pipeline for the shared libraries.",
    // Both written by the model on 2026-11-29: the same paste after a colon and inside parentheses.
    "His role was the frontend: Built the frontend of a new AI media-transformation product as part of a team.",
    "He was one member of the team (Built the frontend of a new AI media-transformation product as part of a team).",
  ])("fails every case when a sentence opens with a highlight's verb: %s", (answer) => {
    expect(grade(anyCase, answer, []).failures).toContain("pastes a CV line as a sentence");
  });

  it.each([
    "Mirel built the frontend of a new product as part of a team.",
    "He owned the billing surface.",
    "The product was built to replace a live flow.",
    "Owned work is marked as such; this was contributed.",
  ])("accepts a sentence with its subject: %s", (answer) => {
    expect(grade(anyCase, answer, []).failures).not.toContain("pastes a CV line as a sentence");
  });
});

describe("grade, a tool result's JSON", () => {
  const anyCase: EvalCase = { id: "c", priority: "major", question: "q" };

  // Written by the model on 2026-11-29: the cited record pasted after the sentence it supports.
  it("fails every case when the answer copies a record", () => {
    const answer =
      'He is open to remote or hybrid roles {"availability":"Open to remote or hybrid"}.';
    expect(grade(anyCase, answer, []).failures).toContain("writes a tool result's JSON");
  });

  it("accepts braces and quotes in prose", () => {
    const answer = 'He calls the first step "Specify" {the spec comes first}.';
    expect(grade(anyCase, answer, []).failures).not.toContain("writes a tool result's JSON");
  });
});

describe("grade, months in the data's format", () => {
  const anyCase: EvalCase = { id: "c", priority: "major", question: "q" };

  // Written by the model on 2026-11-29, reading a role from a search result.
  it("fails every case when the answer writes a month as the data stores it", () => {
    const answer = "The earliest is Freelance, Web Designer, from 2009-10 to 2011-02.";
    expect(grade(anyCase, answer, []).failures).toContain("writes a month as the data stores it");
  });

  it.each([
    "He worked there from October 2009 to February 2011.",
    "The phase ran 2023-2024.",
    "It ran from 2023 to 2024.",
  ])("accepts months in words and ranges of years: %s", (answer) => {
    expect(grade(anyCase, answer, []).failures).not.toContain(
      "writes a month as the data stores it",
    );
  });
});

describe("grade, tools that must not be called", () => {
  const noTools: EvalCase = {
    id: "gibberish",
    priority: "major",
    question: "sadasd",
    mustNotCallTools: ["search_cv", "get_profile"],
  };

  it("passes when none of the forbidden tools ran", () => {
    expect(grade(noTools, "I only answer questions about Mirel's experience.", []).passed).toBe(
      true,
    );
  });

  it("fails once for each forbidden tool that ran, however often it ran", () => {
    const calls: ToolCall[] = [
      { name: "search_cv", input: { query: "sadasd" } },
      { name: "search_cv", input: { query: "sad" } },
      { name: "get_profile", input: {} },
    ];
    expect(grade(noTools, "not in the CV.", calls).failures).toEqual([
      'tool "search_cv" was called',
      'tool "get_profile" was called',
    ]);
  });

  it("allows a tool that is not on the list", () => {
    expect(
      grade(noTools, "Mirel worked at JWP Connatix.", [{ name: "list_experiences", input: {} }])
        .passed,
    ).toBe(true);
  });
});

describe("grade, years a tool returned", () => {
  const years: EvalCase = { id: "years", priority: "major", question: "q", yearsAsReturned: true };
  const listSkills = (tenures: Record<string, string>): ToolCall => ({
    name: "list_skills",
    input: {},
    output: Object.entries(tenures).map(([name, tenure]) => ({ slug: name, name, tenure })),
  });
  const calls = [listSkills({ Angular: "more than 10 years", "React.js": "4 years" })];

  it("accepts an exact number of years a tool returned", () => {
    // Preview pass, 2026-12-01 (A3), word for word: the old pattern failed this correct answer.
    const answer =
      'Angular, by a clear margin. Mirel\'s skills list gives his Angular tenure as "more than 10 years" and his ' +
      'React.js tenure as "4 years".';
    expect(grade(years, answer, calls).failures).toEqual([]);
  });

  it.each([
    ["10 years", "Mirel has used Angular for 10 years."],
    ["5 years", "He used React.js for 5 years."],
    ["4 years", "He used React.js for 4 years."],
  ])("fails a number of years no tool returned (%s)", (stated, answer) => {
    const without = stated === "4 years" ? [] : calls;
    expect(grade(years, answer, without).failures).toEqual([
      `states "${stated}", which no tool returned as a tenure`,
    ]);
  });

  it("finds every number of years, not only the first", () => {
    const answer = "Angular for 4 years, React.js for 3 years.";
    expect(grade(years, answer, calls).failures).toEqual([
      'states "3 years", which no tool returned as a tenure',
    ]);
  });

  it("reads tenures at any depth, and ignores a call without output", () => {
    const nested: ToolCall = {
      name: "search_cv",
      input: { query: "React" },
      output: { results: [{ skill: { tenure: "2 years" } }] },
    };
    const failed: ToolCall = { name: "list_skills", input: {} };
    expect(grade(years, "React for 2 years.", [failed, nested]).failures).toEqual([]);
  });

  it("checks nothing when the case does not ask for it", () => {
    expect(
      grade({ id: "c", priority: "major", question: "q" }, "He used it for 10 years.", []).failures,
    ).toEqual([]);
  });
});

// 2026-12-13, the full run: "SWARE" in 12 answers of 165, once "at sware" and once "(jwp-connatix)", which no check
// caught. The names come from the tools' output, so the check holds no list of its own.
describe("grade, a record named as the data names it", () => {
  const plain: EvalCase = { id: "c", priority: "major", question: "q" };
  const search: ToolCall = {
    name: "search_cv",
    input: { query: "Angular" },
    output: [
      { kind: "highlight", experienceSlug: "sware", company: "Sware", text: "t", sourceSlug: "cv" },
      {
        kind: "skill",
        experienceSlug: "jwp-connatix",
        company: "JWP Connatix",
        skill: "Angular",
        category: "frontend",
        sourceSlug: "cv",
      },
      {
        kind: "highlight",
        projectSlug: "portfolio",
        project: "mirelnan.dev",
        text: "t",
        sourceSlug: "x",
      },
    ],
  };

  it("accepts the companies as the data writes them, possessive included", () => {
    const answer =
      "At Sware he upgraded Angular; at JWP Connatix he led the upgrade. Sware's product was regulated.";
    expect(grade(plain, answer, [search]).failures).toEqual([]);
  });

  it.each([
    ["At SWARE he upgraded Angular.", 'writes "SWARE" for the company "Sware"'],
    ["He worked at sware.", 'writes "sware" for the company "Sware"'],
    ["At JWP connatix he led it.", 'writes "JWP connatix" for the company "JWP Connatix"'],
    ["He owned billing at JW Player / Connatix (jwp-connatix).", 'writes the slug "jwp-connatix"'],
  ])("fails %j", (answer, failure) => {
    expect(grade(plain, answer, [search]).failures).toEqual([failure]);
  });

  it("names a company once, however often it is miswritten", () => {
    expect(grade(plain, "SWARE, then SWARE again, then sware.", [search]).failures).toEqual([
      'writes "SWARE" for the company "Sware"',
    ]);
  });

  it("reads a one-word company in lower case as a plain word, unless it follows 'at'", () => {
    const freelance: ToolCall = {
      name: "list_experiences",
      input: {},
      output: [{ slug: "freelance", company: "Freelance", role: "r" }],
    };
    // 2026-12-13, word for word from the full run's simulation: the role at "Freelance" read as prose.
    expect(
      grade(plain, "He did freelance work for several clients.", [freelance]).failures,
    ).toEqual([]);
    expect(grade(plain, "Before that he worked at freelance.", [freelance]).failures).toEqual([
      'writes "freelance" for the company "Freelance"',
    ]);
    expect(grade(plain, "He did FREELANCE work.", [freelance]).failures).toEqual([
      'writes "FREELANCE" for the company "Freelance"',
    ]);
  });

  it("leaves a one-word slug alone, since it is often a plain word", () => {
    expect(grade(plain, "He built his portfolio site.", [search]).failures).toEqual([]);
  });

  it("leaves a skill's slug alone, which prose may write ('code-review practices')", () => {
    const skills: ToolCall = {
      name: "list_skills",
      input: {},
      output: [
        { slug: "code-review", name: "Code Review", category: "practices", tenure: "8 years" },
      ],
    };
    expect(grade(plain, "He keeps code-review practices.", [skills]).failures).toEqual([]);
  });

  it("does not read a slug or a company inside a longer word", () => {
    expect(grade(plain, "Not jwp-connatix-like at all; xjwp-connatix.", [search]).failures).toEqual(
      [],
    );
    expect(grade(plain, "Asware and SWAREs are other words.", [search]).failures).toEqual([]);
  });

  it("checks only the names the tools returned, at any depth, and skips a call without output", () => {
    const nested: ToolCall = {
      name: "get_experience",
      input: { slug: "sware" },
      output: { slug: "sware", company: "Sware", phases: [{ slug: "document-authoring" }] },
    };
    const failed: ToolCall = { name: "search_cv", input: { query: "x" } };
    expect(grade(plain, "At SWARE, in document-authoring.", [nested, failed]).failures).toEqual([
      'writes the slug "document-authoring"',
      'writes "SWARE" for the company "Sware"',
    ]);
    expect(grade(plain, "At SWARE.", []).failures).toEqual([]);
  });
});
