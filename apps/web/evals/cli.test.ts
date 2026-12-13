import { describe, expect, it } from "vitest";
import {
  errorLine,
  errorMessage,
  modelOption,
  optionValue,
  planText,
  passRateLabel,
  progressLabel,
  repeatsOption,
  selectById,
} from "./cli";

describe("optionValue", () => {
  it("reads the value after the option, and nothing when the option is absent", () => {
    expect(optionValue(["--only", "a,b"], "--only")).toBe("a,b");
    expect(optionValue(["--all"], "--only")).toBeUndefined();
  });

  it("stops on an option written without its value", () => {
    expect(() => optionValue(["--only"], "--only")).toThrow("--only needs a value");
    expect(() => optionValue(["--model", "--only", "x"], "--model")).toThrow(
      "--model needs a value",
    );
  });
});

describe("repeatsOption", () => {
  // Owner rule, 2026-12-06: no default can raise the cost, so a run without --repeats is the cheapest one.
  it("repeats once when --repeats is not given", () => {
    expect(repeatsOption(["--all"])).toBe(1);
  });

  it("takes the repeats given, a whole number from 1", () => {
    expect(repeatsOption(["--repeats", "3"])).toBe(3);
    expect(() => repeatsOption(["--repeats", "0"])).toThrow("--repeats must be");
    expect(() => repeatsOption(["--repeats", "1.5"])).toThrow("--repeats must be");
    expect(() => repeatsOption(["--repeats", "abc"])).toThrow("--repeats must be");
    expect(() => repeatsOption(["--repeats"])).toThrow("--repeats needs a value");
  });
});

describe("modelOption", () => {
  it("takes a model with a price", () => {
    expect(modelOption(["--model", "claude-sonnet-5-5"])).toBe("claude-sonnet-5-5");
  });

  it("assumes none, and refuses one without a price", () => {
    expect(() => modelOption([])).toThrow(
      "Pass --model claude-haiku-5-5 or --model claude-sonnet-5-5",
    );
    expect(() => modelOption(["--model", "claude-opus-5-5"])).toThrow("Pass --model");
  });
});

describe("selectById", () => {
  const cases = [{ id: "a" }, { id: "b" }, { id: "c" }];

  it("takes every case for an empty value", () => {
    expect(selectById(" ", cases).map(({ id }) => id)).toEqual(["a", "b", "c"]);
  });

  it("takes the ids given, in the set's order", () => {
    expect(selectById("c, a", cases).map(({ id }) => id)).toEqual(["a", "c"]);
  });

  it("refuses an unknown id, so a typo cannot pass as a smaller run", () => {
    expect(() => selectById("a,z", cases)).toThrow("Unknown case ids: z");
  });
});

describe("planText", () => {
  const plan = { ids: ["a", "b"], repeats: 3, model: "claude-haiku-5-5", capUsd: 0.5 } as const;

  it("states the cases, the repeats, the calls, the model and the cap", () => {
    expect(planText({ ...plan, unit: "calls", dryRun: false })).toBe(
      "2 cases x 3 repeats = 6 calls on claude-haiku-5-5, stopping at $0.50\n",
    );
  });

  it("lists the cases and says nothing was called on a dry run", () => {
    expect(planText({ ...plan, unit: "questions", dryRun: true })).toBe(
      "2 cases x 3 repeats = 6 questions on claude-haiku-5-5, stopping at $0.50\na, b\ndry run: no call made\n",
    );
  });

  it("stops when no case matches", () => {
    expect(() => planText({ ...plan, ids: [], unit: "calls", dryRun: false })).toThrow(
      "No case matches",
    );
  });
});

describe("progressLabel", () => {
  it("shows the calls made out of the calls planned", () => {
    expect(progressLabel({ done: 7, planned: 120 })).toBe("(7/120)  ");
  });

  it("keeps the same width from the first call to the last of a long run", () => {
    expect(progressLabel({ done: 1, planned: 2 })).toHaveLength(9);
    expect(progressLabel({ done: 999, planned: 999 })).toHaveLength(9);
  });
});

describe("errorMessage", () => {
  it("reads an Error's message, or the value thrown", () => {
    expect(errorMessage(new Error("timed out"))).toBe("timed out");
    expect(errorMessage("rate limited")).toBe("rate limited");
  });
});

describe("errorLine", () => {
  it("names the failed request with the progress, the case and the run", () => {
    expect(
      errorLine({
        progress: { done: 7, planned: 120 },
        id: "or-list",
        run: 2,
        message: "timed out",
      }),
    ).toBe("ERROR (7/120)   or-list #2 timed out\n");
  });
});

describe("passRateLabel", () => {
  it.each([
    [{ passed: 1, total: 1 }, "PASS % (100)"],
    [{ passed: 159, total: 165 }, "PASS % (96) "],
    [{ passed: 2, total: 3 }, "PASS % (66) "],
    [{ passed: 0, total: 4 }, "PASS % (0)  "],
    [{ passed: 0, total: 0 }, "PASS % (0)  "],
  ])("gives %j as %j, rounded down and padded so the columns stay aligned", (graded, label) => {
    expect(passRateLabel(graded)).toBe(label);
  });

  it("never rounds up to 100% while a question has failed", () => {
    expect(passRateLabel({ passed: 999, total: 1000 })).toBe("PASS % (99) ");
  });
});
