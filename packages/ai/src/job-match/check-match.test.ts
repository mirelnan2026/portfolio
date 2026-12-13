import { describe, expect, it } from "vitest";
import { checkMatch, skillsOf, withRequirementIds, type SentRequirement } from "./check-match";
import type { EvidenceList } from "./evidence";
import type { ExtractedRequirement, RequirementMatch } from "./schemas";

const requirement = (overrides: Partial<ExtractedRequirement> = {}): ExtractedRequirement => ({
  text: "React",
  kind: "technology",
  importance: "required",
  minMonths: null,
  checkable: true,
  ...overrides,
});

const answer = (overrides: Partial<RequirementMatch> = {}): RequirementMatch => ({
  requirementId: "r1",
  match: "strong",
  evidenceIds: ["skill:react"],
  ...overrides,
});

const evidence: EvidenceList = {
  items: [
    { id: "career", text: "Professional experience: more than 17 years." },
    { id: "skill:react", text: "React.js (frontend): used 4 years, in roles at JWP Connatix." },
    {
      id: "skill:angular",
      text: "Angular (frontend): used more than 10 years, in roles at JWP Connatix.",
    },
    {
      id: "skill:tanstack-query",
      text: "TanStack Query (frontend): used 2 years, in roles at JWP Connatix.",
    },
    {
      id: "skill:aws",
      text: "Amazon Web Services (AWS) (cloud): used 2 years, in roles at JWP Connatix.",
    },
    { id: "highlight:jwp-connatix:2", text: "Owned the metering and billing surface." },
    { id: "education:upg-finance-and-banking", text: "Bachelor's Degree in Finance and Banking." },
    { id: "language:en", text: "English: C1 (fluent)." },
    { id: "language:ro", text: "Romanian: Native speaker." },
  ],
  skillMonths: new Map([
    ["react", 48],
    ["angular", 125],
    ["tanstack-query", 24],
    ["aws", 24],
  ]),
  careerMonths: 210,
  languageLevels: new Map([
    ["en", "C1"],
    ["ro", "native"],
  ]),
  degrees: new Map([["upg-finance-and-banking", { level: "bachelor", fields: ["finance"] }]]),
};

const sent: SentRequirement[] = withRequirementIds([
  requirement(),
  requirement({ text: "CI/CD", kind: "practice" }),
]);

const check = (matches: RequirementMatch[], requirements = sent) =>
  checkMatch(requirements, evidence, { matches });

describe("withRequirementIds", () => {
  it("numbers the requirements from r1, in their order", () => {
    expect(sent.map(({ id, requirement: { text } }) => [id, text])).toEqual([
      ["r1", "React"],
      ["r2", "CI/CD"],
    ]);
  });
});

describe("checkMatch", () => {
  it("accepts one answer per requirement and returns them in the order sent", () => {
    const result = check([
      answer({ requirementId: "r2", match: "missing", evidenceIds: [] }),
      answer(),
    ]);
    expect(result).toEqual({
      ok: true,
      value: [
        {
          requirementId: "r1",
          match: "strong",
          evidenceIds: ["skill:react"],
          years: null,
          similarTo: [],
          rules: [],
          namedSkills: ["react"],
          unlisted: false,
        },
        {
          requirementId: "r2",
          match: "missing",
          evidenceIds: [],
          years: null,
          similarTo: [],
          rules: [],
          namedSkills: [],
          unlisted: true,
        },
      ],
    });
  });

  it("accepts no answers when nothing was sent", () => {
    expect(check([], [])).toEqual({ ok: true, value: [] });
  });

  it.each([
    [
      "an answer to a requirement never sent",
      [answer(), answer({ requirementId: "r2" }), answer({ requirementId: "r3" })],
      "unknown-requirement",
    ],
    [
      "an id that exists on every object",
      [answer({ requirementId: "constructor" })],
      "unknown-requirement",
    ],
    [
      "a requirement answered twice",
      [answer(), answer(), answer({ requirementId: "r2" })],
      "repeated-requirement",
    ],
    ["a requirement left unanswered", [answer()], "unanswered-requirement"],
    [
      "an evidence id the list does not hold",
      [answer({ evidenceIds: ["skill:vue"] }), answer({ requirementId: "r2" })],
      "unknown-evidence",
    ],
    [
      "an evidence id written by hand",
      [answer({ evidenceIds: ["https://example.com"] }), answer({ requirementId: "r2" })],
      "unknown-evidence",
    ],
    [
      "a strong match without evidence",
      [answer({ evidenceIds: [] }), answer({ requirementId: "r2" })],
      "match-without-evidence",
    ],
    [
      "a partial match without evidence",
      [answer({ match: "partial", evidenceIds: [] }), answer({ requirementId: "r2" })],
      "match-without-evidence",
    ],
    [
      "a missing one with evidence",
      [answer({ match: "missing" }), answer({ requirementId: "r2" })],
      "missing-with-evidence",
    ],
  ] as const)("rejects %s", (_name, matches, failure) => {
    expect(check([...matches])).toEqual({ ok: false, failure });
  });

  it("keeps an evidence id cited twice once, in the order first cited", () => {
    const result = check([
      answer({ evidenceIds: ["skill:react", "highlight:jwp-connatix:2", "skill:react"] }),
      answer({ requirementId: "r2" }),
    ]);
    expect(result.ok && result.value[0]?.evidenceIds).toEqual([
      "skill:react",
      "highlight:jwp-connatix:2",
    ]);
  });
});

describe("checkMatch, the years check", () => {
  const withMonths = (minMonths: number, text: string) =>
    withRequirementIds([requirement({ text, minMonths })]);
  const yearsOf = (minMonths: number, cited: Partial<RequirementMatch>, text = "React") => {
    const result = check([answer(cited)], withMonths(minMonths, text));
    if (!result.ok) throw new Error(result.failure);
    const [match] = result.value;
    return { match: match?.match, years: match?.years };
  };

  it.each([
    ["exactly the months asked", 48, "strong"],
    ["more months than asked", 36, "strong"],
    ["one month fewer than asked", 49, "partial"],
  ] as const)("keeps or lowers Strong when the skill shows %s", (_name, asked, expected) => {
    expect(yearsOf(asked, {})).toEqual({ match: expected, years: { asked, shown: 48 } });
  });

  it('takes the cited skill that shows the most: one of an "or" list is enough', () => {
    expect(
      yearsOf(60, { evidenceIds: ["skill:react", "skill:angular"] }, "React or Angular"),
    ).toEqual({
      match: "strong",
      years: { asked: 60, shown: 125 },
    });
  });

  /** A requirement of experience in general, which only the career can answer. */
  const careerYears = (minMonths: number, evidenceIds: string[]) => {
    const sent = withRequirementIds([
      requirement({ text: "15+ years in software development", kind: "practice", minMonths }),
    ]);
    const result = check([answer({ evidenceIds })], sent);
    if (!result.ok) throw new Error(result.failure);
    return { match: result.value[0]?.match, years: result.value[0]?.years };
  };

  it("uses the career only when no skill is cited", () => {
    expect(careerYears(180, ["career"])).toEqual({
      match: "strong",
      years: { asked: 180, shown: 210 },
    });
  });

  // Owner decision, 2026-12-06: the career's 17 years would claim seven years of TypeScript the CV does not show.
  it("never meets a technology's duration with the career: Strong becomes Partial, nothing shown", () => {
    expect(
      yearsOf(120, { evidenceIds: ["career", "highlight:jwp-connatix:2"] }, "A frontend stack"),
    ).toEqual({
      match: "partial",
      years: { asked: 120, shown: null },
    });
  });

  it("meets the duration of experience in general with the career, and lowers it when the career is short", () => {
    expect(careerYears(240, ["career"])).toEqual({
      match: "partial",
      years: { asked: 240, shown: 210 },
    });
  });

  it("ignores the career when a skill is cited: the skill decides", () => {
    expect(yearsOf(60, { evidenceIds: ["skill:react", "career"] })).toEqual({
      match: "partial",
      years: { asked: 60, shown: 48 },
    });
  });

  it("lowers Strong to Partial when only highlights are cited, with no count shown", () => {
    expect(yearsOf(12, { evidenceIds: ["highlight:jwp-connatix:2"] }, "A frontend stack")).toEqual({
      match: "partial",
      years: { asked: 12, shown: null },
    });
  });

  it("never raises a match: Partial stays Partial when the years are there", () => {
    expect(yearsOf(12, { match: "partial" })).toEqual({
      match: "partial",
      years: { asked: 12, shown: 48 },
    });
  });

  it("keeps Missing as it is, with nothing shown", () => {
    expect(yearsOf(12, { match: "missing", evidenceIds: [] })).toEqual({
      match: "missing",
      years: { asked: 12, shown: null },
    });
  });

  it("gives no years check to a requirement without a duration", () => {
    expect(yearsOf(12, {}).years).not.toBeNull();
    const result = check([answer(), answer({ requirementId: "r2" })]);
    expect(result.ok && result.value.map(({ years }) => years)).toEqual([null, null]);
  });
});

describe("skillsOf", () => {
  it.each([
    ["no category", "React.js: used 4 years"],
    ["a category that is not a slug", "React.js (Front End): used 4 years"],
    ["no name", " (frontend): used 4 years"],
  ])("reads no name from a line with %s", (_, text) => {
    expect(skillsOf({ items: [{ id: "skill:react", text }] })).toEqual([]);
  });

  it("reads a line of repeated brackets in linear time", () => {
    const started = performance.now();
    skillsOf({ items: [{ id: "skill:odd", text: " (".repeat(50_000) + "): used " }] });
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("reads each skill's name from its line, a name with its own bracket included", () => {
    expect(skillsOf(evidence)).toEqual([
      { slug: "react", name: "React.js" },
      { slug: "angular", name: "Angular" },
      { slug: "tanstack-query", name: "TanStack Query" },
      { slug: "aws", name: "Amazon Web Services (AWS)" },
    ]);
  });
});

describe("checkMatch, the related skills", () => {
  const one = (
    text: string,
    kind: ExtractedRequirement["kind"] = "technology",
    minMonths: number | null = null,
  ) => withRequirementIds([requirement({ text, kind, minMonths })]);
  const missing = answer({ match: "missing", evidenceIds: [] });
  const only = (result: ReturnType<typeof check>) => (result.ok ? result.value[0] : undefined);

  it.each(["Vue.js", "vue", "VUE", "Experience with VueJS"])(
    "raises a Missing on %j to Partial, citing the CV skills that do the same job",
    (text) => {
      expect(only(check([missing], one(text)))).toEqual({
        requirementId: "r1",
        match: "partial",
        evidenceIds: ["skill:react", "skill:angular"],
        years: null,
        similarTo: ["Vue.js"],
        rules: ["related"],
        namedSkills: [],
        unlisted: false,
      });
    },
  );

  it("raises a Missing on another name for a CV skill to Strong, with nothing similar to name", () => {
    expect(only(check([missing], one("React Query")))).toMatchObject({
      match: "strong",
      evidenceIds: ["skill:tanstack-query"],
      similarTo: [],
    });
  });

  it("never cites more than a row may hold, however many skills do the job", () => {
    const skillLines = [
      "Redux",
      "NGXS",
      "Syncfusion",
      "PrimeNG",
      "Playwright",
      "Selenium",
      "Nightwatch.js",
    ].map((name) => ({
      id: `skill:${name.toLowerCase().replace(".", "-")}`,
      text: `${name} (frontend): used 2 years, in roles at JWP Connatix.`,
    }));
    const wider: EvidenceList = { ...evidence, items: [...evidence.items, ...skillLines] };
    // Seven skills do the job of the three; the row keeps the first five, in the requirement's order.
    const result = checkMatch(one("MobX, Kendo UI and Cypress"), wider, {
      matches: [answer({ match: "missing", evidenceIds: [] })],
    });
    expect(result.ok && result.value[0]?.evidenceIds).toEqual([
      "skill:redux",
      "skill:ngxs",
      "skill:syncfusion",
      "skill:primeng",
      "skill:playwright",
    ]);
  });

  it("applies to a practice too (CI tools, ways of working)", () => {
    expect(only(check([missing], one("AWS Lambda", "practice")))).toMatchObject({
      match: "partial",
      evidenceIds: ["skill:aws"],
    });
  });

  it.each([
    ["a technology with no equivalent beside it", "Vue.js and Docker"],
    ["a CV skill beside it: the model judged that one", "Vue.js and React"],
    ["no technology at all", "Writing clean code"],
  ])("keeps Missing with %s (%j)", (_case, text) => {
    expect(only(check([missing], one(text)))).toMatchObject({
      match: "missing",
      evidenceIds: [],
      similarTo: [],
    });
  });

  it.each(["leadership", "domain", "other"] as const)(
    "never applies to a %s requirement: leading or knowing a field is not a tool",
    (kind) => {
      expect(only(check([missing], one("Leading the move to Vue.js", kind)))).toMatchObject({
        match: "missing",
      });
    },
  );

  it.each(["strong", "partial"] as const)("never touches a %s answer", (match) => {
    const given = answer({ match, evidenceIds: ["skill:react"] });
    expect(only(check([given], one("Vue.js")))).toMatchObject({
      match,
      evidenceIds: ["skill:react"],
      similarTo: [],
    });
  });

  it("cites only skills the evidence holds: none, and the row stays Missing", () => {
    const withoutFrontend = {
      ...evidence,
      items: evidence.items.filter(({ id }) => id !== "skill:react" && id !== "skill:angular"),
    };
    const result = checkMatch(one("Vue.js"), withoutFrontend, { matches: [missing] });
    expect(result.ok && result.value[0]).toMatchObject({ match: "missing", similarTo: [] });
  });

  it("runs the years check after: a raised Strong without the years asked becomes Partial", () => {
    expect(only(check([missing], one("3 years of React Query", "technology", 36)))).toEqual({
      requirementId: "r1",
      match: "partial",
      evidenceIds: ["skill:tanstack-query"],
      years: { asked: 36, shown: 24 },
      similarTo: [],
      rules: ["alias", "years"],
      namedSkills: ["tanstack-query"],
      unlisted: false,
    });
  });
});

describe("checkMatch, the named skills", () => {
  const one = (
    text: string,
    kind: ExtractedRequirement["kind"] = "technology",
    minMonths: number | null = null,
  ) => withRequirementIds([requirement({ text, kind, minMonths })]);
  const only = (result: ReturnType<typeof check>) => (result.ok ? result.value[0] : undefined);

  it("checks a duration against the skill the requirement names, never another one the model cited", () => {
    // Angular shows more than 10 years; React.js, the skill asked, 4.
    expect(
      only(
        check(
          [answer({ evidenceIds: ["skill:angular"] })],
          one("5+ years of React", "technology", 60),
        ),
      ),
    ).toEqual({
      requirementId: "r1",
      match: "partial",
      evidenceIds: ["skill:react", "skill:angular"],
      years: { asked: 60, shown: 48 },
      similarTo: [],
      rules: ["named-skill", "years"],
      namedSkills: ["react"],
      unlisted: false,
    });
  });

  it("reads the skill through another of its names", () => {
    expect(
      only(
        check(
          [answer({ evidenceIds: ["skill:angular"] })],
          one("3+ years of React Query", "technology", 36),
        ),
      ),
    ).toMatchObject({
      match: "partial",
      evidenceIds: ["skill:tanstack-query", "skill:angular"],
      years: { asked: 36, shown: 24 },
    });
  });

  it("keeps Strong when the named skill's own years reach the ask", () => {
    expect(
      only(
        check(
          [answer({ evidenceIds: ["skill:angular"] })],
          one("3+ years of React", "technology", 36),
        ),
      ),
    ).toMatchObject({ match: "strong", years: { asked: 36, shown: 48 } });
  });

  it("cites the named skill first without a duration, and keeps the model's level", () => {
    expect(
      only(
        check(
          [answer({ match: "partial", evidenceIds: ["highlight:jwp-connatix:2"] })],
          one("React"),
        ),
      ),
    ).toMatchObject({
      match: "partial",
      evidenceIds: ["skill:react", "highlight:jwp-connatix:2"],
      years: null,
    });
  });

  it("cites the named skill once when the model cited it already", () => {
    expect(only(check([answer({ evidenceIds: ["skill:react"] })], one("React")))).toMatchObject({
      evidenceIds: ["skill:react"],
    });
  });

  it("never cites more than a row may hold", () => {
    const many = [
      "skill:aws",
      "skill:angular",
      "skill:tanstack-query",
      "highlight:jwp-connatix:2",
      "career",
    ];
    const checked = only(check([answer({ evidenceIds: many })], one("React")));
    expect(checked?.evidenceIds).toEqual([
      "skill:react",
      "skill:aws",
      "skill:angular",
      "skill:tanstack-query",
      "highlight:jwp-connatix:2",
    ]);
  });

  it("never raises a Missing on a CV skill: the model may have read more in the requirement", () => {
    expect(
      only(check([answer({ match: "missing", evidenceIds: [] })], one("Fine-tuning React"))),
    ).toMatchObject({ match: "missing", evidenceIds: [] });
  });

  it.each([
    ["a related technology beside it", "React and Vue.js"],
    ["a technology the CV lacks beside it", "React and Docker"],
    ["no technology at all", "Building a design system"],
  ])("leaves the model's citations with %s", (_, text) => {
    expect(
      only(check([answer({ evidenceIds: ["skill:angular"] })], one(text, "technology", 60))),
    ).toMatchObject({ evidenceIds: ["skill:angular"], years: { asked: 60, shown: 125 } });
  });

  it.each(["leadership", "domain", "other"] as const)(
    "leaves a %s requirement to the model",
    (kind) => {
      expect(
        only(
          check(
            [answer({ evidenceIds: ["skill:angular"] })],
            one("Leading a React team", kind, 60),
          ),
        ),
      ).toMatchObject({ evidenceIds: ["skill:angular"], years: { asked: 60, shown: 125 } });
    },
  );
});

describe("checkMatch, evidence of one kind", () => {
  const one = (text: string, kind: ExtractedRequirement["kind"]) =>
    withRequirementIds([requirement({ text, kind })]);
  const only = (result: ReturnType<typeof check>) => (result.ok ? result.value[0] : undefined);
  const degree = "education:upg-finance-and-banking";
  const english = "language:en";
  const billing = "highlight:jwp-connatix:2";

  it("drops a degree cited for an industry and keeps the model's level on the rest", () => {
    const cited = answer({ match: "partial", evidenceIds: [billing, degree] });
    expect(only(check([cited], one("Experience in fintech or banking", "domain")))).toMatchObject({
      match: "partial",
      evidenceIds: [billing],
    });
  });

  it.each([
    ["strong", "domain", degree],
    ["partial", "domain", degree],
    ["strong", "other", english],
    ["partial", "practice", english],
    ["strong", "education", english],
    ["strong", "language", degree],
  ] as const)(
    "makes a %s %s requirement resting only on %s Missing, with no evidence",
    (match, kind, id) => {
      expect(only(check([answer({ match, evidenceIds: [id] })], one("Something", kind)))).toEqual({
        requirementId: "r1",
        match: "missing",
        evidenceIds: [],
        years: null,
        similarTo: [],
        rules: ["one-kind"],
        namedSkills: [],
        unlisted: kind === "practice",
      });
    },
  );

  it.each([
    ["education", degree],
    ["language", english],
  ] as const)("keeps the evidence of its own kind on a %s requirement", (kind, id) => {
    expect(
      only(check([answer({ match: "strong", evidenceIds: [id] })], one("Something", kind))),
    ).toMatchObject({ match: "strong", evidenceIds: [id] });
  });

  it("drops both from a row that cites them with other evidence", () => {
    const cited = answer({ match: "strong", evidenceIds: [degree, billing, english] });
    expect(only(check([cited], one("Billing systems", "domain")))).toMatchObject({
      match: "strong",
      evidenceIds: [billing],
    });
  });

  it("still lets the related skills raise a technology left with nothing", () => {
    const cited = answer({ match: "partial", evidenceIds: [english] });
    expect(only(check([cited], one("Vue.js", "technology")))).toMatchObject({
      match: "partial",
      evidenceIds: ["skill:react", "skill:angular"],
      similarTo: ["Vue.js"],
    });
  });

  it("checks the years on what is left: a degree carries no duration", () => {
    const sentWithYears = withRequirementIds([
      requirement({ text: "3+ years in fintech", kind: "domain", minMonths: 36 }),
    ]);
    const cited = answer({ match: "strong", evidenceIds: [degree, "career"] });
    expect(only(check([cited], sentWithYears))).toMatchObject({
      match: "strong",
      evidenceIds: ["career"],
      years: { asked: 36, shown: 210 },
    });
  });
});

describe("checkMatch, the language check", () => {
  const one = (text: string, kind: ExtractedRequirement["kind"] = "language") =>
    withRequirementIds([requirement({ text, kind })]);
  const only = (result: ReturnType<typeof check>) => (result.ok ? result.value[0] : undefined);
  const missing = answer({ match: "missing", evidenceIds: [] });
  const strongOnEnglish = answer({ match: "strong", evidenceIds: ["language:en"] });

  it.each([
    ["Fluent English", "strong"],
    ["English at B2 level or above", "strong"],
    ["English", "strong"],
    ["Excellent written English", "strong"],
    ["Limba engleză nivel avansat", "strong"],
  ] as const)("judges %j %s on English at C1, whatever the model said", (text, match) => {
    expect(only(check([missing], one(text)))).toEqual({
      requirementId: "r1",
      match,
      evidenceIds: ["language:en"],
      years: null,
      similarTo: [],
      rules: ["language"],
      namedSkills: [],
      unlisted: false,
    });
  });

  it.each(["English at C2 level", "Native English speaker", "Near-native English"])(
    "judges %j Partial on English at C1: the same language at a lower level",
    (text) => {
      expect(only(check([missing], one(text)))).toMatchObject({
        match: "partial",
        evidenceIds: ["language:en"],
      });
      expect(only(check([strongOnEnglish], one(text)))).toMatchObject({ match: "partial" });
    },
  );

  it("judges a native speaker's language Strong at any level asked", () => {
    expect(only(check([missing], one("Native Romanian speaker")))).toMatchObject({
      match: "strong",
      evidenceIds: ["language:ro"],
    });
  });

  it.each(["German", "Fluent French", "Germană nivel mediu"])(
    "judges %j Missing, with no evidence, when the CV does not have the language",
    (text) => {
      const wrong = answer({ match: "partial", evidenceIds: ["language:en"] });
      expect(only(check([wrong], one(text)))).toMatchObject({ match: "missing", evidenceIds: [] });
    },
  );

  it("cites the language alone, whatever else the model cited", () => {
    const cited = answer({ match: "strong", evidenceIds: ["language:en", "career"] });
    expect(only(check([cited], one("Fluent English")))).toMatchObject({
      evidenceIds: ["language:en"],
    });
  });

  it.each([
    ["English or German", "language"],
    ["Clear communication with stakeholders", "language"],
    ["Fluent English", "other"],
  ] as const)("leaves %j (%s) to the model", (text, kind) => {
    const partial = answer({ match: "partial", evidenceIds: ["language:en"] });
    const result = only(check([partial], one(text, kind)));
    expect(result).toMatchObject({ match: kind === "language" ? "partial" : "missing" });
  });

  it("leaves a language whose level the CV does not give to the model, unless no level is asked", () => {
    const unknown: EvidenceList = {
      ...evidence,
      languageLevels: new Map([["en", null]]),
    };
    const partial = answer({ match: "partial", evidenceIds: ["language:en"] });
    const asked = (text: string) => checkMatch(one(text), unknown, { matches: [partial] });
    expect(only(asked("English at C2 level"))).toMatchObject({ match: "partial" });
    expect(only(asked("English"))).toMatchObject({ match: "strong" });
  });
});

describe("checkMatch, the degree check", () => {
  const one = (text: string, kind: ExtractedRequirement["kind"] = "education") =>
    withRequirementIds([requirement({ text, kind })]);
  const only = (result: ReturnType<typeof check>) => (result.ok ? result.value[0] : undefined);
  const missing = answer({ match: "missing", evidenceIds: [] });
  const degree = "education:upg-finance-and-banking";

  it.each([
    ["A bachelor's degree", "strong"],
    ["A university degree", "strong"],
    ["A degree in economics or finance", "strong"],
    ["Licență în științe economice", "strong"],
    ["A master's degree", "partial"],
    ["PhD in Finance", "partial"],
  ] as const)("judges %j %s on a bachelor's in finance, whatever the model said", (text, match) => {
    expect(only(check([missing], one(text)))).toEqual({
      requirementId: "r1",
      match,
      evidenceIds: [degree],
      years: null,
      similarTo: [],
      rules: ["degree"],
      namedSkills: [],
      unlisted: false,
    });
  });

  it.each([
    "A bachelor's degree in computer science",
    "BSc in Computer Science or a related field",
    "A technical degree",
    "An MBA",
  ])("judges %j Missing, with no evidence: another field", (text) => {
    const wrong = answer({ match: "partial", evidenceIds: [degree] });
    expect(only(check([wrong], one(text)))).toMatchObject({ match: "missing", evidenceIds: [] });
  });

  it.each([
    ["AWS certification", "education"],
    ["A degree in computer science or equivalent experience", "education"],
    ["A degree in a relevant field", "education"],
    ["A bachelor's degree", "other"],
  ] as const)("leaves %j (%s) to the model", (text, kind) => {
    const partial = answer({ match: "partial", evidenceIds: [degree] });
    expect(only(check([partial], one(text, kind)))).toMatchObject({
      match: kind === "education" ? "partial" : "missing",
    });
  });

  it("leaves it to the model when a CV degree cannot be read", () => {
    const unread: EvidenceList = {
      ...evidence,
      degrees: new Map([["upg-finance-and-banking", null]]),
    };
    const partial = answer({ match: "partial", evidenceIds: [degree] });
    expect(
      only(checkMatch(one("A master's degree"), unread, { matches: [partial] })),
    ).toMatchObject({
      match: "partial",
    });
  });

  it("answers Missing when the CV has no degree", () => {
    const none: EvidenceList = { ...evidence, degrees: new Map() };
    const wrong = answer({ match: "partial", evidenceIds: [degree] });
    expect(only(checkMatch(one("A bachelor's degree"), none, { matches: [wrong] }))).toMatchObject({
      match: "missing",
      evidenceIds: [],
    });
  });

  it("cites the degree that answers best when the CV has several", () => {
    const two: EvidenceList = {
      ...evidence,
      items: [...evidence.items, { id: "education:msc-finance", text: "Master's in Finance." }],
      degrees: new Map([
        ["upg-finance-and-banking", { level: "bachelor", fields: ["finance"] }],
        ["msc-finance", { level: "master", fields: ["finance"] }],
      ]),
    };
    expect(only(checkMatch(one("A master's degree"), two, { matches: [missing] }))).toMatchObject({
      match: "strong",
      evidenceIds: ["education:msc-finance"],
    });
  });
});

describe("checkMatch, the rules that changed a row", () => {
  const one = (text: string, kind: ExtractedRequirement["kind"] = "technology") =>
    withRequirementIds([requirement({ text, kind })]);
  const only = (result: ReturnType<typeof check>) => (result.ok ? result.value[0] : undefined);

  it("names none when the model's answer stands, even when a rule ran and agreed", () => {
    const english = answer({ match: "strong", evidenceIds: ["language:en"] });
    expect(only(check([english], one("Fluent English", "language")))?.rules).toEqual([]);
    expect(only(check([answer()], one("React")))?.rules).toEqual([]);
  });

  it("names the named skills only when they changed the evidence", () => {
    const angular = answer({ evidenceIds: ["skill:angular"] });
    expect(only(check([angular], one("React")))?.rules).toEqual(["named-skill"]);
  });

  it("names the alias when another name for a skill raised a Missing", () => {
    const missing = answer({ match: "missing", evidenceIds: [] });
    expect(only(check([missing], one("React Query")))?.rules).toEqual(["alias"]);
  });
});

describe("checkMatch, the skills a requirement names and the unlisted ones", () => {
  const one = (text: string, kind: ExtractedRequirement["kind"] = "technology") =>
    withRequirementIds([requirement({ text, kind })]);
  const only = (result: ReturnType<typeof check>) => (result.ok ? result.value[0] : undefined);
  const missing = answer({ match: "missing", evidenceIds: [] });

  it("names the CV skills a technology names, by name or another of its names, each once", () => {
    expect(only(check([missing], one("React, React and AWS")))?.namedSkills).toEqual([
      "react",
      "aws",
    ]);
    expect(only(check([missing], one("React Query")))?.namedSkills).toEqual(["tanstack-query"]);
    expect(only(check([missing], one("TanStack Query and React Query")))?.namedSkills).toEqual([
      "tanstack-query",
    ]);
  });

  it("marks a technology or a practice naming nothing the lists know as unlisted", () => {
    expect(only(check([missing], one("NewMonitor")))).toMatchObject({
      namedSkills: [],
      unlisted: true,
    });
    expect(only(check([missing], one("Some new practice", "practice")))?.unlisted).toBe(true);
  });

  it("never marks a technology the lists know, or another kind, as unlisted", () => {
    expect(only(check([missing], one("Vue.js")))?.unlisted).toBe(false);
    expect(only(check([missing], one("Java")))?.unlisted).toBe(false);
    expect(only(check([missing], one("NewMonitor", "domain")))?.unlisted).toBe(false);
  });

  it("never marks a row that found its evidence, Strong or Partial, as unlisted", () => {
    const strong = answer({ match: "strong", evidenceIds: ["skill:react"] });
    const partial = answer({ match: "partial", evidenceIds: ["skill:react"] });
    expect(only(check([strong], one("Working knowledge of SQL data stores")))?.unlisted).toBe(
      false,
    );
    expect(only(check([partial], one("A modern web framework")))?.unlisted).toBe(false);
  });

  it.each([
    "Familiarity with containerization",
    "Containerisation",
    "Familiarity with infrastructure-as-code",
    "Infrastructure as code (IaC)",
    "Experience with IaC tools",
  ])("knows %j as a family the CV lacks: Missing, and not unlisted", (text) => {
    expect(only(check([missing], one(text)))).toMatchObject({
      match: "missing",
      unlisted: false,
    });
    expect(only(check([missing], one("NewMonitor", "leadership")))?.namedSkills).toEqual([]);
  });
});
