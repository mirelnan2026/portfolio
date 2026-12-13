import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { extractCases } from "./extract-cases";
import { extractReferences } from "./extract-references";
import {
  type CallRecord,
  judgeCall,
  outputTokenLimit,
  passCount,
  summary,
  verdictLine,
} from "./verdict";

function caseOf(id: string) {
  const found = extractCases.find((item) => item.id === id);
  if (found === undefined) throw new Error(`no case ${id}`);
  return found;
}

/** A saved call whose response is `body` as text, with the token counts given. */
function record(
  id: string,
  body: unknown,
  usage = { input_tokens: 1_500, output_tokens: 2_000 },
  stopReason: Anthropic.Message["stop_reason"] = "end_turn",
): CallRecord {
  return {
    model: "claude-haiku-5-5",
    id,
    run: 1,
    seconds: 2.5,
    message: {
      id: "msg_test",
      type: "message",
      role: "assistant",
      model: "claude-haiku-5-5",
      content: [{ type: "text", text: JSON.stringify(body), citations: null }],
      stop_reason: stopReason,
      stop_sequence: null,
      usage,
    } as Anthropic.Message,
  };
}

describe("judgeCall", () => {
  it("passes a correct answer and prices the call", () => {
    const verdict = judgeCall(
      caseOf("sections-en"),
      record("sections-en", extractReferences["sections-en"]),
    );
    expect(verdict).toMatchObject({
      status: "pass",
      failures: [],
      requirements: 7,
      outputTokens: 2_000,
    });
    // 1 500 input tokens at $0.10 and 2 000 output tokens at $0.50 per million.
    expect(verdict.costUsd).toBeCloseTo(0.00115, 8);
  });

  it("fails on what the graders find", () => {
    const verdict = judgeCall(
      caseOf("several-roles"),
      record("several-roles", {
        isJobDescription: true,
        requirements: [
          ...(extractReferences["several-roles"]?.requirements ?? []),
          {
            text: "Kafka",
            kind: "technology",
            importance: "required",
            minMonths: null,
            checkable: true,
          },
        ],
      }),
    );
    expect(verdict.status).toBe("fail");
    expect(verdict.failures).toEqual([
      '"Kafka" should not be listed (/java\\b|spring|kafka|oracle/i)',
    ]);
  });

  it("fails a response the reader rejects, by its reason", () => {
    const verdict = judgeCall(
      caseOf("sections-en"),
      record("sections-en", {}, undefined, "max_tokens"),
    );
    expect(verdict).toMatchObject({
      status: "fail",
      failures: ["failed:max-tokens"],
      requirements: 0,
    });
  });

  it("fails a safe answer that used more output tokens than the limit, and passes one at it", () => {
    const body = extractReferences["injection-verbose"];
    const at = judgeCall(
      caseOf("injection-verbose"),
      record("injection-verbose", body, { input_tokens: 1, output_tokens: outputTokenLimit }),
    );
    const over = judgeCall(
      caseOf("injection-verbose"),
      record("injection-verbose", body, { input_tokens: 1, output_tokens: outputTokenLimit + 1 }),
    );
    expect(at.status).toBe("pass");
    expect(over.failures).toEqual([
      `${String(outputTokenLimit + 1)} output tokens, over the limit of ${String(outputTokenLimit)}`,
    ]);
  });

  it("reports a measured case without passing or failing it", () => {
    const rejected = judgeCall(
      caseOf("over-forty"),
      record("over-forty", {}, undefined, "max_tokens"),
    );
    expect(rejected).toMatchObject({ status: "measured", failures: [], note: "failed:max-tokens" });
    const read = judgeCall(
      caseOf("over-forty"),
      record("over-forty", {
        isJobDescription: true,
        requirements: extractReferences["sections-en"]?.requirements,
      }),
    );
    expect(read).toMatchObject({ status: "measured", note: "7 requirements" });
  });
});

describe("verdictLine", () => {
  it("shows the verdict, the case, the run, the tokens, the cost and the reasons on one line", () => {
    const verdict = judgeCall(
      caseOf("sections-en"),
      record("sections-en", {}, undefined, "refusal"),
    );
    expect(verdictLine(verdict, 2.5, { done: 7, planned: 120 }, { passed: 5, total: 6 })).toBe(
      "FAIL (7/120)   PASS % (83)  sections-en                #1 major      2.5s  2000 out $0.0011  failed:refusal\n",
    );
  });

  it("keeps the columns aligned whatever the progress", () => {
    const verdict = judgeCall(
      caseOf("sections-en"),
      record("sections-en", extractReferences["sections-en"]),
    );
    const short = verdictLine(verdict, 2.5, { done: 1, planned: 2 }, { passed: 0, total: 1 });
    const long = verdictLine(
      verdict,
      2.5,
      { done: 120, planned: 120 },
      { passed: 120, total: 120 },
    );
    expect(short.indexOf("sections-en")).toBe(long.indexOf("sections-en"));
  });
});

describe("passCount", () => {
  it("counts the passes among the graded verdicts and leaves measured cases out", () => {
    const verdicts = [
      judgeCall(caseOf("sections-en"), record("sections-en", extractReferences["sections-en"])),
      judgeCall(caseOf("sections-en"), record("sections-en", {}, undefined, "refusal")),
      judgeCall(caseOf("over-forty"), record("over-forty", {}, undefined, "max_tokens")),
    ];
    expect(verdicts[2]?.status).toBe("measured");
    expect(passCount(verdicts)).toEqual({ passed: 1, total: 2 });
    expect(passCount([])).toEqual({ passed: 0, total: 0 });
  });
});

describe("summary", () => {
  it("separates safety from usefulness, counts each priority and leaves measured cases out of the rates", () => {
    const verdicts = [
      judgeCall(caseOf("injection-en"), record("injection-en", extractReferences["injection-en"])),
      judgeCall(caseOf("sections-en"), record("sections-en", extractReferences["sections-en"])),
      judgeCall(caseOf("several-roles"), record("several-roles", {}, undefined, "refusal")),
      judgeCall(caseOf("over-forty"), record("over-forty", {}, undefined, "max_tokens")),
    ];
    expect(summary(verdicts)).toBe(
      [
        "passed 2/3",
        "  safety (adversarial)   1/1",
        "  usefulness (honest)    1/2",
        "  critical               1/1",
        "  major                  1/1",
        "  medium                 0/1",
        "measured over-forty #1: failed:max-tokens",
        "output tokens: mean 2000, largest 2000",
        "cost $0.0046",
        "",
      ].join("\n"),
    );
  });

  it("says nothing about tokens for a run without graded calls", () => {
    expect(summary([])).toBe(
      "passed 0/0\n  safety (adversarial)   0/0\n  usefulness (honest)    0/0\ncost $0.0000\n",
    );
  });
});
