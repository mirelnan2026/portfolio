import type { Language } from "../entities/language";

/**
 * The levels of a spoken language, lowest first: the CEFR's six, then a native speaker's (owner decision,
 * 2026-12-13). A level at or above the one asked meets it; any lower one is the same language at a lower level.
 */
export const languageLevels = ["A1", "A2", "B1", "B2", "C1", "C2", "native"] as const;

export type LanguageLevel = (typeof languageLevels)[number];

/** A language a requirement asks for: its ISO 639-1 code, as the CV's languages have, and the lowest level asked. */
export interface LanguageAsked {
  code: string;
  /** Null when the requirement names no level ("English", "Excellent written English"): any level meets it. */
  level: LanguageLevel | null;
}

/**
 * The names a requirement may give a language, English and Romanian, lower case, with the Romanian genitive for the
 * most asked ("limbii engleze"). The Romanian names without diacritics are listed only where they are not another word
 * ("rusa", "turca" are left out).
 */
const languageNames: readonly { code: string; names: readonly string[] }[] = [
  { code: "en", names: ["english", "engleză", "engleza", "engleze"] },
  { code: "ro", names: ["romanian", "română", "romana", "române"] },
  { code: "de", names: ["german", "germană", "germana", "germane", "deutsch"] },
  { code: "fr", names: ["french", "franceză", "franceza", "franceze"] },
  { code: "es", names: ["spanish", "spaniolă", "spaniola", "spaniole"] },
  { code: "it", names: ["italian", "italiană", "italiana", "italiene"] },
  { code: "pt", names: ["portuguese", "portugheză", "portugheza"] },
  { code: "nl", names: ["dutch", "olandeză", "olandeza"] },
  { code: "pl", names: ["polish", "poloneză", "poloneza"] },
  { code: "hu", names: ["hungarian", "maghiară", "maghiara"] },
  { code: "cs", names: ["czech", "cehă"] },
  { code: "sk", names: ["slovak", "slovacă"] },
  { code: "bg", names: ["bulgarian", "bulgară"] },
  { code: "sr", names: ["serbian", "sârbă"] },
  { code: "hr", names: ["croatian", "croată"] },
  { code: "uk", names: ["ukrainian", "ucraineană", "ucraineana"] },
  { code: "ru", names: ["russian", "rusă"] },
  { code: "el", names: ["greek", "greacă"] },
  { code: "tr", names: ["turkish", "turcă"] },
  { code: "sv", names: ["swedish", "suedeză", "suedeza"] },
  { code: "da", names: ["danish", "daneză", "daneza"] },
  { code: "no", names: ["norwegian", "norvegiană", "norvegiana"] },
  { code: "fi", names: ["finnish", "finlandeză", "finlandeza"] },
  { code: "he", names: ["hebrew", "ebraică", "ebraica"] },
  { code: "ar", names: ["arabic", "arabă"] },
  { code: "hi", names: ["hindi"] },
  { code: "zh", names: ["chinese", "mandarin", "chineză", "chineza"] },
  { code: "ja", names: ["japanese", "japoneză", "japoneza"] },
  { code: "ko", names: ["korean", "coreeană", "coreeana"] },
];

/** A CEFR level as written, "C1" or "b2". */
const cefrPattern = /(?<![\p{L}\d])([abc][12])(?![\p{L}\d])/giu;

/**
 * The words that name a level, each read as the lowest CEFR level it can mean. "Fluent" is C1, as the evidence and
 * the chat read it (owner decision, 2026-12-11). A word that says how good without a level ("excellent", "strong",
 * "good") names none, so any level meets it. "Near-native" is C2, below the native its words contain, so the lowest
 * level found wins; "upper-intermediate" is B2, so the plain "intermediate" skips it, and "non-native" names no level.
 */
const levelWords: readonly { pattern: RegExp; level: LanguageLevel }[] = [
  {
    pattern:
      /(?<![\p{L}-])(native|nativ[ăa]?|mother tongue|limb[ăa] matern[ăa]|first language)(?![\p{L}])(?![- ]like)/iu,
    level: "native",
  },
  {
    pattern: /(?<![\p{L}])(near[- ]native|native[- ]like|aproape nativ[ăa]?)(?![\p{L}])/iu,
    level: "C2",
  },
  {
    pattern:
      /(?<![\p{L}])(fluent|fluently|fluency|fluent[ăa]|fluen[țt][ăa]|advanced|avansat[ăa]?|proficient|proficiency)(?![\p{L}])/iu,
    level: "C1",
  },
  {
    pattern: /(?<![\p{L}])(upper[- ]intermediate|business[- ]level|business english)(?![\p{L}])/iu,
    level: "B2",
  },
  {
    pattern: /(?<![\p{L}-])(?<!upper[- ])(intermediate|conversational|nivel mediu)(?![\p{L}])/iu,
    level: "B1",
  },
  { pattern: /(?<![\p{L}])(basic|elementary|de baz[ăa])(?![\p{L}])/iu, level: "A2" },
  { pattern: /(?<![\p{L}])(beginner|[îi]ncep[ăa]tor)(?![\p{L}])/iu, level: "A1" },
];

const rank = (level: LanguageLevel): number => languageLevels.indexOf(level);

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const namePatterns = languageNames.map(({ code, names }) => ({
  code,
  pattern: new RegExp(
    `(?<![\\p{L}\\d])(${names.map(escapeRegExp).join("|")})(?![\\p{L}\\d])`,
    "iu",
  ),
}));

/** Every level the text names, CEFR codes as written ("C1", "b2") and the words as their lowest level. */
function levelsIn(text: string): LanguageLevel[] {
  const written = [...text.matchAll(cefrPattern)].map(
    ([code]) => code.toUpperCase() as LanguageLevel,
  );
  const named = levelWords.filter(({ pattern }) => pattern.test(text)).map(({ level }) => level);
  return [...written, ...named];
}

/**
 * The language a requirement asks for and the lowest level it names ("English at B2 level or above" is B2, "C1/C2"
 * is C1), read from the owner's lists, never by a model. Null when it names no language it knows, or more than one
 * ("English or German" is the model's to judge).
 */
export function languageAsked(text: string): LanguageAsked | null {
  const codes = namePatterns.filter(({ pattern }) => pattern.test(text)).map(({ code }) => code);
  const [code] = codes;
  if (code === undefined || codes.length > 1) return null;
  const levels = levelsIn(text);
  const level =
    levels.length === 0
      ? null
      : levels.reduce((lowest, next) => (rank(next) < rank(lowest) ? next : lowest));
  return { code, level };
}

/**
 * The level the CV shows for a language: its CEFR level, or native when the CV's words say a native speaker; null
 * when it gives neither.
 */
export function languageLevelShown(
  language: Pick<Language, "cefrLevel" | "proficiency">,
): LanguageLevel | null {
  if (language.cefrLevel !== null) return language.cefrLevel;
  return /\bnative\b/i.test(language.proficiency) ? "native" : null;
}

/** Whether the level shown meets the level asked: at it or above. */
export function meetsLanguageLevel(shown: LanguageLevel, asked: LanguageLevel): boolean {
  return rank(shown) >= rank(asked);
}
