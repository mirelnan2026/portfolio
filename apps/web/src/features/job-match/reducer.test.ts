import { fail, ok } from "@mirelnan/domain";
import { describe, expect, it } from "vitest";
import type { JobMatchReply } from "./client";
import type { ResultRow } from "./contract";
import {
  analyseBlocker,
  characterCount,
  initialJobMatchState,
  type JobMatchAction,
  jobMatchReducer,
  type JobMatchState,
  showsEarlierResult,
} from "./reducer";

/** A description long enough to analyse. */
const description =
  `Senior Frontend Engineer. ${"We need TypeScript and React. ".repeat(10)}`.trim();
const otherDescription = `${description} Angular is a plus.`;

function row(
  text: string,
  match: ResultRow["match"],
  importance: ResultRow["importance"],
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

const rows = [
  row("Kubernetes", "missing", "nice-to-have"),
  row("TypeScript", "strong", "required"),
  row("React", "partial", "required"),
];
const matched = ok({ outcome: "matched" as const, atLimit: false, rows, forInterview: [] });

function run(...actions: JobMatchAction[]): JobMatchState {
  return actions.reduce(jobMatchReducer, initialJobMatchState);
}

function from(state: JobMatchState, ...actions: JobMatchAction[]): JobMatchState {
  return actions.reduce(jobMatchReducer, state);
}

const typed = (text: string): JobMatchAction => ({ type: "edited", text });
const cancelled: JobMatchAction = { type: "cancelled" };
const started = (requestId: number): JobMatchAction => ({ type: "started", requestId });
const reply = (requestId: number, value: JobMatchReply): JobMatchAction => ({
  type: "replied",
  requestId,
  reply: value,
});

describe("characterCount", () => {
  it("counts the cleaned text, as the route does", () => {
    expect(characterCount("  React\r\n")).toBe(5);
    expect(characterCount("Re\u200Bact")).toBe(5);
    expect(characterCount("")).toBe(0);
  });
});

describe("analyseBlocker", () => {
  it.each([
    ["", "empty"],
    ["   \n\u200B ", "empty"],
    ["x".repeat(199), "too-short"],
    [`${"x".repeat(199)}\u200B\u200B`, "too-short"],
    ["x".repeat(200), null],
    ["x".repeat(10_000), null],
    ["x".repeat(10_001), "too-long"],
    [` ${"x".repeat(10_000)} \r\n`, null],
  ])("is %#: %s", (text, blocker) => {
    expect(analyseBlocker(run(typed(text)))).toBe(blocker);
  });

  it("is running while an analysis runs, whatever the text", () => {
    expect(analyseBlocker(run(typed(description), started(1)))).toBe("running");
  });

  it("is unchanged once the text was analysed, even with other spacing", () => {
    const done = run(typed(description), started(1), reply(1, matched));
    expect(analyseBlocker(done)).toBe("unchanged");
    expect(analyseBlocker(jobMatchReducer(done, typed(`\n${description}  `)))).toBe("unchanged");
    expect(analyseBlocker(jobMatchReducer(done, typed(otherDescription)))).toBeNull();
  });

  it("is unchanged after a description that was not a job description too (no second model call)", () => {
    const done = run(
      typed(description),
      started(1),
      reply(1, ok({ outcome: "not-a-job-description" })),
    );
    expect(analyseBlocker(done)).toBe("unchanged");
  });

  it("lets the same text be analysed again after a failure or a cancel", () => {
    expect(
      analyseBlocker(run(typed(description), started(1), reply(1, fail("unavailable")))),
    ).toBeNull();
    expect(analyseBlocker(run(typed(description), started(1), { type: "cancelled" }))).toBeNull();
  });
});

describe("jobMatchReducer", () => {
  it("starts with an empty field and nothing shown", () => {
    expect(initialJobMatchState).toEqual({
      status: "idle",
      text: "",
      shown: null,
      restored: false,
      rejected: null,
    });
  });

  it("does not start while the text cannot be analysed", () => {
    const short = run(typed("too short"));
    expect(jobMatchReducer(short, started(1))).toBe(short);
    const running = run(typed(description), started(1));
    expect(jobMatchReducer(running, started(2))).toBe(running);
  });

  it("shows a result grouped once, with the starting importance at each row's index", () => {
    const state = run(typed(description), started(1), reply(1, matched));
    expect(state.status).toBe("idle");
    if (state.shown === null) throw new Error("no result");
    expect(state.shown.importances).toEqual(["low", "high", "high"]);
    expect(state.shown.groups.map(({ match }) => match)).toEqual(["strong", "partial", "missing"]);
  });

  it("remembers the text that was sent, not the one typed while it ran", () => {
    const state = run(typed(description), started(1), typed(otherDescription), reply(1, matched));
    expect(state.text).toBe(otherDescription);
    expect(state.shown?.analysedText).toBe(description);
    expect(analyseBlocker(state)).toBeNull();
  });

  it("keeps the previous result (the page hides it) while a new analysis runs, and brings it back after it fails", () => {
    const done = run(typed(description), started(1), reply(1, matched));
    const running = run(
      typed(description),
      started(1),
      reply(1, matched),
      typed(otherDescription),
      started(2),
    );
    expect(running.status).toBe("analysing");
    expect(running.shown).toEqual(done.shown);
    const failed = jobMatchReducer(running, reply(2, fail("daily-limit")));
    expect(failed).toMatchObject({
      status: "failed",
      failure: "daily-limit",
      shown: done.shown,
      restored: true,
    });
  });

  it("goes back to idle, without an error, when the visitor cancels or the request is aborted", () => {
    expect(run(typed(description), started(1), { type: "cancelled" })).toEqual({
      status: "idle",
      text: description,
      shown: null,
      // Nothing came back: there was no result to restore.
      restored: false,
      rejected: null,
    });
    expect(run(typed(description), started(1), reply(1, fail("aborted"))).status).toBe("idle");
  });

  describe("a text that is not a job description", () => {
    const notJob = reply(2, ok({ outcome: "not-a-job-description" }));
    const done = run(typed(description), started(1), reply(1, matched));

    // Code review, 2026-12-08: the reply replaced the result, so the table and the importances set were lost.
    it("keeps the earlier result, importances included, and remembers the rejected text", () => {
      const edited = jobMatchReducer(done, {
        type: "importance-set",
        index: 0,
        importance: "high",
      });
      const state = from(edited, typed(otherDescription), started(2), notJob);
      expect(state).toEqual({
        status: "idle",
        text: otherDescription,
        shown: edited.shown,
        restored: true,
        rejected: otherDescription,
      });
    });

    it("blocks the rejected text and the analysed one, but not a third", () => {
      const state = from(done, typed(otherDescription), started(2), notJob);
      expect(analyseBlocker(state)).toBe("unchanged");
      expect(analyseBlocker(jobMatchReducer(state, typed(description)))).toBe("unchanged");
      expect(analyseBlocker(jobMatchReducer(state, typed(`${otherDescription} More.`)))).toBeNull();
    });

    it("is forgotten once a new request starts, so a cancel does not bring its alert back", () => {
      const rejected = from(done, typed(otherDescription), started(2), notJob);
      const third = `${otherDescription} More.`;
      const state = from(rejected, typed(third), started(3), { type: "cancelled" });
      expect(state).toMatchObject({ status: "idle", rejected: null, shown: done.shown });
    });

    it("is forgotten when a result arrives", () => {
      const rejected = from(done, typed(otherDescription), started(2), notJob);
      const third = `${otherDescription} More.`;
      const state = from(rejected, typed(third), started(3), reply(3, matched));
      expect(state.rejected).toBeNull();
      expect(state.shown?.analysedText).toBe(third);
    });
  });

  describe("stages", () => {
    const stage = (requestId: number, value: "extracting" | "matching"): JobMatchAction => ({
      type: "stage-reached",
      requestId,
      stage: value,
    });

    it("starts with no stage, then follows the route's", () => {
      const running = run(typed(description), started(1));
      expect(running).toMatchObject({ status: "analysing", stage: null });
      expect(from(running, stage(1, "extracting"))).toMatchObject({ stage: "extracting" });
      expect(from(running, stage(1, "extracting"), stage(1, "matching"))).toMatchObject({
        stage: "matching",
      });
    });

    it("ignores a stage of an older request, or one after the request ended", () => {
      const second = run(
        typed(description),
        started(1),
        { type: "cancelled" },
        typed(otherDescription),
        started(2),
      );
      expect(jobMatchReducer(second, stage(1, "matching"))).toBe(second);
      const ended = from(second, reply(2, matched));
      expect(jobMatchReducer(ended, stage(2, "matching"))).toBe(ended);
    });

    it("starts each request without the stage of the one before", () => {
      const state = run(
        typed(description),
        started(1),
        stage(1, "matching"),
        reply(1, fail("unavailable")),
        started(2),
      );
      expect(state).toMatchObject({ status: "analysing", stage: null });
    });
  });

  describe("a result that came back", () => {
    const done = run(typed(description), started(1), reply(1, matched));
    const again = from(done, typed(otherDescription), started(2));

    it.each([
      ["a failure", reply(2, fail("daily-limit"))],
      ["a text that is not a job description", reply(2, ok({ outcome: "not-a-job-description" }))],
      ["a cancel", cancelled],
      ["an aborted request", reply(2, fail("aborted"))],
    ])("is marked after %s, and the page names the description it answered", (_case, ended) => {
      const state = jobMatchReducer(again, ended);
      expect(state).toMatchObject({ restored: true, shown: done.shown });
      expect(showsEarlierResult(state)).toBe(true);
    });

    it("is not marked once a new result replaces it", () => {
      const state = from(again, reply(2, matched));
      expect(state.restored).toBe(false);
      expect(showsEarlierResult(state)).toBe(false);
    });

    it("is not named as earlier while an analysis runs, nor while the field holds the text it answered", () => {
      const back = from(again, { type: "cancelled" });
      expect(showsEarlierResult(from(back, started(3)))).toBe(false);
      expect(showsEarlierResult(from(back, typed(` ${description}\n`)))).toBe(false);
      expect(showsEarlierResult(from(back, typed(description), typed(otherDescription)))).toBe(
        true,
      );
    });

    it("keeps its importances when it comes back", () => {
      const edited = jobMatchReducer(done, {
        type: "importance-set",
        index: 0,
        importance: "high",
      });
      const state = from(edited, typed(otherDescription), started(2), { type: "cancelled" });
      expect(state.shown?.importances).toEqual(["high", "high", "high"]);
    });

    it("never marks a first result, nor a first request that failed", () => {
      expect(done.restored).toBe(false);
      expect(showsEarlierResult(done)).toBe(false);
      const failed = run(typed(description), started(1), reply(1, fail("unavailable")));
      expect(failed.restored).toBe(false);
      expect(showsEarlierResult(failed)).toBe(false);
    });
  });

  it("ignores a reply to an older request, or one after a cancel", () => {
    const second = run(
      typed(description),
      started(1),
      { type: "cancelled" },
      typed(otherDescription),
      started(2),
    );
    expect(jobMatchReducer(second, reply(1, matched))).toBe(second);
    const cancelled = run(typed(description), started(1), { type: "cancelled" });
    expect(jobMatchReducer(cancelled, reply(1, matched))).toBe(cancelled);
  });

  it("clears the error when a new analysis starts", () => {
    const state = run(typed(description), started(1), reply(1, fail("unavailable")), started(2));
    expect(state).toMatchObject({ status: "analysing", requestId: 2 });
    expect(state).not.toHaveProperty("failure");
  });

  it("keeps the error while the visitor edits the text", () => {
    const state = run(
      typed(description),
      started(1),
      reply(1, fail("too-fast")),
      typed(otherDescription),
    );
    expect(state).toMatchObject({ status: "failed", failure: "too-fast", text: otherDescription });
  });

  describe("importance-set", () => {
    const done = run(typed(description), started(1), reply(1, matched));

    it("changes one row's importance and never the order of the rows", () => {
      const state = jobMatchReducer(done, { type: "importance-set", index: 0, importance: "high" });
      if (state.shown === null || done.shown === null) throw new Error("no result");
      expect(state.shown.importances).toEqual(["high", "high", "high"]);
      expect(state.shown.groups).toBe(done.shown.groups);
      expect(done.shown.importances).toEqual(["low", "high", "high"]);
    });

    it.each([-1, 3, 1.5])("ignores index %d, which is no row", (index) => {
      expect(jobMatchReducer(done, { type: "importance-set", index, importance: "high" })).toBe(
        done,
      );
    });

    it("ignores it without a matched result", () => {
      const notJob = run(
        typed(description),
        started(1),
        reply(1, ok({ outcome: "not-a-job-description" })),
      );
      expect(
        jobMatchReducer(notJob, { type: "importance-set", index: 0, importance: "high" }),
      ).toBe(notJob);
      expect(
        jobMatchReducer(initialJobMatchState, {
          type: "importance-set",
          index: 0,
          importance: "high",
        }),
      ).toBe(initialJobMatchState);
    });
  });
});
