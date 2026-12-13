/**
 * The levels of a university degree, lowest first (owner decision, 2026-12-13). A degree at or above the level asked,
 * in a field asked, meets it; a lower one is the same thing at a lower level.
 */
export const degreeLevels = ["bachelor", "master", "doctorate"] as const;

export type DegreeLevel = (typeof degreeLevels)[number];

/** A degree a requirement asks for, or one the CV shows: its lowest level, and its fields. */
export interface Degree {
  /** Null when no level is named: "A degree in finance" is met by any degree in finance. */
  level: DegreeLevel | null;
  /** The fields named, by family; null when none is named ("A bachelor's degree": any field). */
  fields: readonly string[] | null;
}

/**
 * The families of fields of study, by the words that name them in English and Romanian, lower case. A field counts as
 * the same as another only within one family: the owner's list (2026-12-13) puts finance, banking and economics in
 * one; accounting and business are other fields. The other families are listed so a field asked is recognised, and
 * answered Missing when the CV's degree is not in it ("Computer Science or a related field" with finance shown).
 */
const fieldFamilies: readonly { family: string; names: readonly string[] }[] = [
  {
    family: "finance",
    names: [
      "finance",
      "financial",
      "banking",
      "economics",
      "economic",
      "economy",
      "finanțe",
      "finante",
      "financiar",
      "financiară",
      "bănci",
      "banci",
      "bancar",
      "economie",
      "economice",
      "economică",
    ],
  },
  {
    family: "computer-science",
    names: [
      "computer science",
      "computing",
      "informatics",
      "informatică",
      "informatica",
      "calculatoare",
      "software engineering",
      "computer engineering",
      "information technology",
      "data science",
    ],
  },
  {
    family: "engineering",
    names: [
      "engineering",
      "inginerie",
      "electronics",
      "electronică",
      "automatică",
      "telecommunications",
    ],
  },
  {
    family: "mathematics",
    names: [
      "mathematics",
      "maths",
      "math",
      "matematică",
      "matematica",
      "statistics",
      "statistică",
      "physics",
      "fizică",
    ],
  },
  {
    family: "stem",
    names: ["stem", "technical", "tehnic", "tehnică", "tehnice", "science", "sciences"],
  },
  {
    family: "business",
    names: [
      "business",
      "business administration",
      "management",
      "administrarea afacerilor",
      "marketing",
    ],
  },
  { family: "accounting", names: ["accounting", "contabilitate"] },
  { family: "design", names: ["design", "human-computer interaction", "hci"] },
];

/** Acronyms read only as written, in capitals: "IT" and "CS" are fields, "it" is a word. */
const fieldAcronyms: readonly { family: string; acronym: string }[] = [
  { family: "computer-science", acronym: "CS" },
  { family: "computer-science", acronym: "IT" },
  { family: "business", acronym: "MBA" },
];

/**
 * The words that name a level. "Bachelor of Science" and "Master of Arts" name a level, not the field science: those
 * words are removed before the fields are read.
 */
const levelWords: readonly { pattern: RegExp; level: DegreeLevel }[] = [
  {
    pattern: /(?<![\p{L}])(bachelor'?s?|b\.?sc|b\.?eng|licen[țt][ăa]|undergraduate)(?![\p{L}])/iu,
    level: "bachelor",
  },
  { pattern: /(?<![\p{L}])(BA|BS)(?![\p{L}])/u, level: "bachelor" },
  {
    pattern:
      /(?<![\p{L}])(master'?s?|m\.?sc|m\.?eng|masterat|postgraduate|graduate degree)(?![\p{L}])/iu,
    level: "master",
  },
  { pattern: /(?<![\p{L}])(MA|MS|MBA)(?![\p{L}])/u, level: "master" },
  { pattern: /(?<![\p{L}])(ph\.?d|doctorate|doctoral|doctorat)(?![\p{L}])/iu, level: "doctorate" },
];

/**
 * A degree named without its level ("a university degree", "studii superioare"): a bachelor's, the lowest a degree
 * can be, read only when no level is named ("A master's degree" is a master's).
 */
const genericDegree =
  /(?<![\p{L}])(degree|diplom[ăa] universitar[ăa]|studii superioare|studii universitare)(?![\p{L}])/iu;

/** Words that make the requirement something else than a degree, or open it to what a CV cannot settle. */
const notADegree =
  /(?<![\p{L}])(certification|certificate|certified|certificat|certificare|equivalent|echivalent[ăa]?|or experience|sau experien[țt][ăa])(?![\p{L}])/iu;

/**
 * A field named in words the families do not know: "in a relevant field", "în domeniu", or a word before "degree"
 * that is not part of naming a degree ("a nursing degree"; "a university degree" is any field).
 */
const unknownField = /(?<![\p{L}])(?:in|în)\s+\p{L}|field|domeniu|discipline/iu;

/** "Bachelor of Science", "Master of Arts": part of the degree's name, not a field. */
const ofDegree = /(?<![\p{L}])of\s+(?:science|sciences|arts)(?![\p{L}])/giu;

/** The words that may stand before "degree" without naming a field. */
const degreeWords: ReadonlySet<string> = new Set([
  "a",
  "an",
  "the",
  "university",
  "college",
  "academic",
  "higher",
  "first",
  "bachelor",
  "master",
  "undergraduate",
  "postgraduate",
  "graduate",
  "doctoral",
  "advanced",
  "completed",
]);

const rank = (level: DegreeLevel): number => degreeLevels.indexOf(level);

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const familyPatterns = fieldFamilies.map(({ family, names }) => ({
  family,
  pattern: new RegExp(
    `(?<![\\p{L}\\d])(${names.map(escapeRegExp).join("|")})(?![\\p{L}\\d])`,
    "iu",
  ),
}));

function lowest(levels: readonly DegreeLevel[]): DegreeLevel | null {
  return levels.reduce<DegreeLevel | null>(
    (low, next) => (low === null || rank(next) < rank(low) ? next : low),
    null,
  );
}

/** The levels and the field families a text names; `unknown` when it names a field the families do not know. */
function read(text: string): { levels: DegreeLevel[]; fields: string[]; unknown: boolean } {
  const named = levelWords.filter(({ pattern }) => pattern.test(text)).map(({ level }) => level);
  const levels: DegreeLevel[] =
    named.length === 0 && genericDegree.test(text) ? ["bachelor"] : named;
  const fieldText = text.replace(ofDegree, " ");
  const fields = [
    ...new Set([
      ...familyPatterns
        .filter(({ pattern }) => pattern.test(fieldText))
        .map(({ family }) => family),
      ...fieldAcronyms
        .filter(({ acronym }) =>
          new RegExp(`(?<![\\p{L}])${acronym}(?![\\p{L}])`, "u").test(fieldText),
        )
        .map(({ family }) => family),
    ]),
  ];
  const before = /([\p{L}'’]+)\s+degree/iu.exec(fieldText)?.[1]?.toLowerCase();
  const unknownBefore = before !== undefined && !degreeWords.has(before.replace(/['’]s?$/, ""));
  return {
    levels,
    fields,
    unknown: fields.length === 0 && (unknownField.test(fieldText) || unknownBefore),
  };
}

/**
 * The degree a requirement asks for, read from the owner's lists, never by a model: the lowest level named
 * ("Bachelor's or Master's" is a bachelor's) and every field named ("economics or finance": either meets it). Null,
 * so the model judges it, when the text names no degree, is a certification, accepts equivalent experience, or names
 * a field the lists do not know.
 */
export function degreeAsked(text: string): Degree | null {
  if (notADegree.test(text)) return null;
  const { levels, fields, unknown } = read(text);
  if (levels.length === 0 || unknown) return null;
  return { level: lowest(levels), fields: fields.length === 0 ? null : fields };
}

/**
 * The degree the CV shows, read from its name ("Bachelor's Degree in Finance and Banking": a bachelor's, in
 * finance). Null when the name gives no level or no field the families know, so a requirement on it stays the
 * model's.
 */
export function degreeShown(name: string): Degree | null {
  const { levels, fields } = read(name);
  if (levels.length === 0 || fields.length === 0) return null;
  const level = levels.reduce((high, next) => (rank(next) > rank(high) ? next : high));
  return { level, fields };
}

/** How a degree shown answers a degree asked: Strong, Partial (the field, at a lower level) or Missing. */
export function degreeMatch(shown: Degree, asked: Degree): "strong" | "partial" | "missing" {
  const inField =
    asked.fields === null || (shown.fields ?? []).some((field) => asked.fields?.includes(field));
  if (!inField) return "missing";
  if (asked.level === null || shown.level === null) return "strong";
  return rank(shown.level) >= rank(asked.level) ? "strong" : "partial";
}
