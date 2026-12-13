import { describe, expect, it } from "vitest";
import type { InterviewItem, ResultRow } from "./contract";
import { debugDataOf } from "./debug-data";
import { groupRows } from "./groups";
import type { ShownResult } from "./reducer";
import { summaryOf } from "./summary";

const react: ResultRow = {
  text: "5+ years of React",
  kind: "technology",
  importance: "required",
  minMonths: 60,
  match: "partial",
  years: { asked: 60, shown: 48 },
  similarTo: [],
  checks: { rules: ["years"], unlisted: false },
  evidence: [
    {
      id: "skill:react",
      label: "React.js",
      context: "4 years",
      ownership: null,
      href: "/?skill=react#skills",
    },
  ],
};

const graphql: ResultRow = {
  text: "GraphQL",
  kind: "technology",
  importance: "nice-to-have",
  minMonths: null,
  match: "strong",
  years: null,
  similarTo: [],
  checks: { rules: [], unlisted: false },
  evidence: [],
};

const docker: ResultRow = {
  ...graphql,
  text: "Docker",
  match: "missing",
  checks: { rules: [], unlisted: true },
};

const authorisation: InterviewItem = {
  text: "Authorisation to work in the EU",
  kind: "logistics",
  importance: "required",
};

function shown(overrides: Partial<ShownResult> = {}): ShownResult {
  const rows = overrides.rows ?? [react, graphql, docker];
  return {
    analysedText: "We are hiring a senior frontend engineer…",
    atLimit: false,
    rows,
    forInterview: [authorisation],
    groups: groupRows(rows),
    importances: ["high", "low", "low"],
    ...overrides,
  };
}

const now = new Date(Date.UTC(2026, 11, 11, 12, 30));

describe("debugDataOf", () => {
  it("names the data, the build and when it was copied, and keeps the description it answered", () => {
    expect(debugDataOf(shown(), "preview@1a2b3c4", now)).toMatchObject({
      kind: "job-match-debug",
      version: 1,
      build: "preview@1a2b3c4",
      copiedAt: "2026-12-11T12:30:00.000Z",
      description: "We are hiring a senior frontend engineer…",
      atLimit: false,
      forInterview: [authorisation],
    });
  });

  it("keeps each row whole, in the description's order, with its importance and its points", () => {
    const { rows } = debugDataOf(shown(), "local", now);
    expect(rows).toEqual([
      {
        ...react,
        startingImportance: "high",
        pageImportance: "high",
        points: { atStake: 4, earned: 2 },
      },
      {
        ...graphql,
        startingImportance: "low",
        pageImportance: "low",
        points: { atStake: 1, earned: 1 },
      },
      {
        ...docker,
        startingImportance: "low",
        pageImportance: "low",
        points: { atStake: 1, earned: 0 },
      },
    ]);
  });

  it("keeps what the code's checks did to each row: the rules that changed it, and an unlisted technology", () => {
    expect(debugDataOf(shown(), "local", now).rows.map(({ checks }) => checks)).toEqual([
      { rules: ["years"], unlisted: false },
      { rules: [], unlisted: false },
      { rules: [], unlisted: true },
    ]);
  });

  it("follows an importance the visitor changed, and says what it started at", () => {
    const data = debugDataOf(
      shown({ importances: ["medium", "not-counted", "low"] }),
      "local",
      now,
    );
    expect(
      data.rows.map(({ startingImportance, pageImportance, points }) => ({
        startingImportance,
        pageImportance,
        points,
      })),
    ).toEqual([
      { startingImportance: "high", pageImportance: "medium", points: { atStake: 2, earned: 1 } },
      {
        startingImportance: "low",
        pageImportance: "not-counted",
        points: { atStake: 0, earned: 0 },
      },
      { startingImportance: "low", pageImportance: "low", points: { atStake: 1, earned: 0 } },
    ]);
    expect(data.coverage).toEqual({ earned: 1, total: 3, band: "some" });
  });

  it("gives the coverage in points, as the page's table does, with its band", () => {
    // 2 of 4 for React, 1 of 1 for GraphQL, 0 of 1 for Docker: 3 of 6, exactly half, so not "more than half".
    expect(debugDataOf(shown(), "local", now).coverage).toEqual({
      earned: 3,
      total: 6,
      band: "some",
    });
  });

  it("gives the summary the page shows", () => {
    const result = shown();
    expect(debugDataOf(result, "local", now).summary).toEqual(
      summaryOf({
        rows: result.rows,
        importances: result.importances,
        forInterview: result.forInterview,
      }),
    );
  });

  it("has no coverage band and no rows when nothing was checkable", () => {
    const data = debugDataOf(shown({ rows: [], importances: [] }), "local", now);
    expect(data.rows).toEqual([]);
    expect(data.coverage).toEqual({ earned: 0, total: 0, band: null });
    expect(data.forInterview).toEqual([authorisation]);
  });

  it("round-trips through JSON unchanged, so what is pasted is what the page held", () => {
    const data = debugDataOf(shown(), "local", now);
    expect(JSON.parse(JSON.stringify(data))).toEqual(data);
  });
});
