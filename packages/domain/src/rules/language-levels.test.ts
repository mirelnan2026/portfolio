import { describe, expect, it } from "vitest";
import {
  languageAsked,
  languageLevelShown,
  languageLevels,
  meetsLanguageLevel,
} from "./language-levels";

describe("languageAsked", () => {
  it.each([
    ["Fluent English", "en", "C1"],
    ["English at B2 level or above", "en", "B2"],
    ["English at C2 level", "en", "C2"],
    ["english c1/c2", "en", "C1"],
    ["Native English speaker", "en", "native"],
    ["English as a first language", "en", "native"],
    ["Native-level English", "en", "native"],
    ["Near-native English", "en", "C2"],
    ["near native English", "en", "C2"],
    ["Native-like English", "en", "C2"],
    ["Advanced English", "en", "C1"],
    ["Professional working proficiency in English", "en", "C1"],
    ["Upper-intermediate English", "en", "B2"],
    ["Upper intermediate English", "en", "B2"],
    ["Business-level English", "en", "B2"],
    ["Intermediate German", "de", "B1"],
    ["Conversational Spanish", "es", "B1"],
    ["Basic French", "fr", "A2"],
    ["Beginner Italian", "it", "A1"],
    ["Limba engleză nivel avansat", "en", "C1"],
    ["Engleză fluentă", "en", "C1"],
    ["Cunoașterea limbii germane la nivel mediu", "de", "B1"],
    ["Cunoștințe de limba engleză", "en", null],
    ["Limba engleze", "en", null],
    ["Limba germană nivel mediu", "de", "B1"],
    ["Română nativ", "ro", "native"],
    ["Engleză aproape nativă", "en", "C2"],
    ["Germană, nivel de bază", "de", "A2"],
  ])("reads %j as %j at %j", (text, code, level) => {
    expect(languageAsked(text)).toEqual({ code, level });
  });

  it.each(["English", "Romanian", "Excellent written and spoken English", "Strong English skills"])(
    "reads %j as the language at any level",
    (text) => {
      expect(languageAsked(text)?.level).toBeNull();
    },
  );

  it("never reads a longer phrase as its plain word", () => {
    expect(languageAsked("Non-native English is fine")).toEqual({ code: "en", level: null });
  });

  it.each(["English or German", "Fluent English and French", "Teamwork", "Polishing the UI"])(
    "leaves %j to the model: no language it knows, or more than one",
    (text) => {
      expect(languageAsked(text)).toBeNull();
    },
  );

  it("gives the same answer however many times it is asked", () => {
    expect(languageAsked("Fluent English")).toEqual(languageAsked("Fluent English"));
    expect(languageAsked("Intermediate German")).toEqual({ code: "de", level: "B1" });
    expect(languageAsked("Intermediate German")).toEqual({ code: "de", level: "B1" });
  });
});

describe("languageLevelShown", () => {
  it("is the CEFR level when the CV has one", () => {
    expect(
      languageLevelShown({ cefrLevel: "C1", proficiency: "Professional working proficiency" }),
    ).toBe("C1");
  });

  it("is native for a native speaker", () => {
    expect(languageLevelShown({ cefrLevel: null, proficiency: "Native speaker" })).toBe("native");
  });

  it("is unknown when the CV gives neither", () => {
    expect(languageLevelShown({ cefrLevel: null, proficiency: "Working knowledge" })).toBeNull();
  });
});

describe("meetsLanguageLevel", () => {
  it("is met at the level asked or above", () => {
    expect(meetsLanguageLevel("C1", "C1")).toBe(true);
    expect(meetsLanguageLevel("C1", "B2")).toBe(true);
    expect(meetsLanguageLevel("native", "C2")).toBe(true);
  });

  it("is not met at any lower level", () => {
    expect(meetsLanguageLevel("C1", "C2")).toBe(false);
    expect(meetsLanguageLevel("C2", "native")).toBe(false);
    expect(meetsLanguageLevel("A1", "C1")).toBe(false);
  });

  it("orders the levels from A1 to native", () => {
    expect(languageLevels).toEqual(["A1", "A2", "B1", "B2", "C1", "C2", "native"]);
  });
});
