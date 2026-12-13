import { describe, expect, it } from "vitest";
import { degreeAsked, degreeMatch, degreeShown } from "./degree-levels";

describe("degreeAsked", () => {
  it.each([
    ["A bachelor's degree", "bachelor", null],
    ["A university degree", "bachelor", null],
    ["Bachelor's or Master's degree", "bachelor", null],
    ["A master's degree", "master", null],
    ["MSc preferred", "master", null],
    ["PhD", "doctorate", null],
    ["Studii superioare", "bachelor", null],
    ["Diplomă de licență", "bachelor", null],
    ["Masterat", "master", null],
    ["A degree in economics or finance", "bachelor", ["finance"]],
    ["A master's degree in Finance", "master", ["finance"]],
    ["A degree in Economics", "bachelor", ["finance"]],
    ["A bachelor's degree in banking", "bachelor", ["finance"]],
    ["Licență în științe economice", "bachelor", ["finance"]],
    ["A bachelor's degree in computer science", "bachelor", ["computer-science", "stem"]],
    ["BSc in Computer Science or a related field", "bachelor", ["computer-science", "stem"]],
    ["A degree in CS", "bachelor", ["computer-science"]],
    ["A technical degree", "bachelor", ["stem"]],
    ["A degree in a STEM field", "bachelor", ["stem"]],
    ["A degree in accounting", "bachelor", ["accounting"]],
    ["An MBA", "master", ["business"]],
    ["Facultatea de Automatică și Calculatoare", null, null],
  ] as const)("reads %j as %j in %j", (text, level, fields) => {
    expect(degreeAsked(text)).toEqual(level === null ? null : { level, fields });
  });

  it.each([
    "AWS certification",
    "A degree in computer science or equivalent experience",
    "Licență în informatică sau experiență echivalentă",
    "A degree in a relevant field",
    "A degree in any discipline",
    "A nursing degree",
    "A law degree",
    "A relevant degree",
    "Teamwork",
  ])("leaves %j to the model", (text) => {
    expect(degreeAsked(text)).toBeNull();
  });

  it("never reads the science of a Bachelor of Science as a field", () => {
    expect(degreeAsked("A Bachelor of Science")).toEqual({ level: "bachelor", fields: null });
  });

  it("reads IT and CS only in capitals", () => {
    expect(degreeAsked("A degree in IT")?.fields).toEqual(["computer-science"]);
    expect(degreeAsked("A degree, ideally with it")?.fields).toBeNull();
  });
});

describe("degreeShown", () => {
  it("reads the CV's degree: its level and its field", () => {
    expect(degreeShown("Bachelor's Degree in Finance and Banking")).toEqual({
      level: "bachelor",
      fields: ["finance"],
    });
  });

  it("reads the highest level the name gives", () => {
    expect(degreeShown("Master of Science in Computer Science")?.level).toBe("master");
  });

  it("is unknown without a level or a field the lists know", () => {
    expect(degreeShown("Diploma in Pottery")).toBeNull();
    expect(degreeShown("Finance course")).toBeNull();
  });
});

describe("degreeMatch", () => {
  const finance = { level: "bachelor", fields: ["finance"] } as const;

  it.each([
    [{ level: "bachelor", fields: null }, "strong"],
    [{ level: "bachelor", fields: ["finance"] }, "strong"],
    [{ level: null, fields: ["finance"] }, "strong"],
    [{ level: "bachelor", fields: ["computer-science", "finance"] }, "strong"],
    [{ level: "master", fields: null }, "partial"],
    [{ level: "doctorate", fields: ["finance"] }, "partial"],
    [{ level: "bachelor", fields: ["computer-science", "stem"] }, "missing"],
    [{ level: "master", fields: ["accounting"] }, "missing"],
    [{ level: "bachelor", fields: ["business"] }, "missing"],
  ] as const)("answers %j %s with a bachelor's in finance", (asked, match) => {
    expect(degreeMatch(finance, asked)).toBe(match);
  });

  it("meets a level at or below the one shown", () => {
    expect(
      degreeMatch({ level: "master", fields: ["finance"] }, { level: "bachelor", fields: null }),
    ).toBe("strong");
  });
});
