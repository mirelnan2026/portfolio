import type { MatchLevel, RequirementImportance } from "@mirelnan/ai";
import { describe, expect, it } from "vitest";
import type { ResultRow } from "./contract";
import { groupRows, matchLabels } from "./groups";

function row(
  text: string,
  match: MatchLevel,
  importance: RequirementImportance = "required",
): ResultRow {
  return {
    text,
    kind: "technology",
    importance,
    minMonths: null,
    match,
    years: null,
    similarTo: [],
    checks: { rules: [], unlisted: false },
    evidence: [],
  };
}

/** Each group as `match: text, text…`, so a wrong order reads at a glance. */
function shape(rows: ResultRow[]): string[] {
  return groupRows(rows).map(
    ({ match, rows: placed }) => `${match}: ${placed.map(({ row: { text } }) => text).join(", ")}`,
  );
}

describe("groupRows", () => {
  it("puts Strong, then Partial, then Missing, whatever the description's order", () => {
    expect(
      shape([row("Kubernetes", "missing"), row("React", "partial"), row("CI/CD", "strong")]),
    ).toEqual(["strong: CI/CD", "partial: React", "missing: Kubernetes"]);
  });

  it("puts required before nice to have inside a group, then keeps the description's order", () => {
    expect(
      shape([
        row("GraphQL", "strong", "nice-to-have"),
        row("TypeScript", "strong"),
        row("Storybook", "strong", "nice-to-have"),
        row("Angular", "strong"),
      ]),
    ).toEqual(["strong: TypeScript, Angular, GraphQL, Storybook"]);
  });

  it("leaves out a group with no rows, never Partial · 0", () => {
    expect(
      groupRows([row("CI/CD", "strong"), row("Go", "missing")]).map(({ match }) => match),
    ).toEqual(["strong", "missing"]);
  });

  it("keeps each row's place in the response, which keys its importance", () => {
    const groups = groupRows([
      row("Go", "missing"),
      row("CI/CD", "strong"),
      row("React", "partial"),
    ]);
    expect(groups.flatMap(({ rows }) => rows.map(({ index }) => index))).toEqual([1, 2, 0]);
  });

  it("has no groups without rows", () => {
    expect(groupRows([])).toEqual([]);
  });

  it("labels every match level", () => {
    expect(matchLabels).toEqual({ strong: "Strong", partial: "Partial", missing: "Missing" });
  });
});
