import { jobMatchLimits } from "@mirelnan/ai";
import { describe, expect, it, vi } from "vitest";
import { maxStreamBytes, readJobMatchReply, requestJobMatch } from "./client";
import type { JobMatchResponse, ResultRow } from "./contract";
import { jobMatchMessages, pageFailureLines } from "./messages";

const row: ResultRow = {
  text: "5+ years of React",
  kind: "technology",
  importance: "required",
  minMonths: 60,
  match: "partial",
  years: { asked: 60, shown: 48 },
  similarTo: [],
  checks: { rules: [], unlisted: false },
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

const matched: JobMatchResponse = {
  outcome: "matched",
  atLimit: false,
  rows: [
    row,
    {
      text: "Kubernetes",
      kind: "technology",
      importance: "nice-to-have",
      minMonths: null,
      match: "missing",
      years: null,
      similarTo: [],
      checks: { rules: [], unlisted: false },
      evidence: [],
    },
  ],
  forInterview: [
    { text: "Authorisation to work in the EU", kind: "logistics", importance: "required" },
  ],
};

describe("readJobMatchReply", () => {
  it("reads an analysis as the route sends it", () => {
    expect(readJobMatchReply(200, matched)).toEqual({ ok: true, value: matched });
  });

  it("reads text that is not a job description as an outcome, not a failure", () => {
    expect(readJobMatchReply(200, { outcome: "not-a-job-description" })).toEqual({
      ok: true,
      value: { outcome: "not-a-job-description" },
    });
  });

  it("drops fields it does not know, so a field added later reaches nothing", () => {
    const reply = readJobMatchReply(200, {
      ...matched,
      debug: "x",
      rows: [{ ...row, note: "model text" }],
    });
    expect(reply).toEqual({ ok: true, value: { ...matched, rows: [row] } });
  });

  it.each([
    ["another site", "https://example.com/#skills"],
    ["a protocol-relative link", "//example.com/#skills"],
    ["a script", "javascript:alert(1)"],
    ["another path", "/accessibility#main"],
    ["a query other than a skill", "/?next=/x#skills"],
    ["no fragment", "/?skill=react"],
  ])("keeps the evidence but drops a link to %s", (_case, href) => {
    const evidence = row.evidence.map((item) => ({ ...item, href }));
    const reply = readJobMatchReply(200, { ...matched, rows: [{ ...row, evidence }] });
    expect(
      reply.ok && reply.value.outcome === "matched" && reply.value.rows[0]?.evidence[0],
    ).toEqual({
      ...row.evidence[0],
      href: null,
    });
  });

  it("reads what the code's checks did to a row", () => {
    const checks = { rules: ["related", "years"], unlisted: true };
    const reply = readJobMatchReply(200, { ...matched, rows: [{ ...row, checks }] });
    expect(reply.ok && reply.value.outcome === "matched" && reply.value.rows[0]?.checks).toEqual(
      checks,
    );
  });

  it.each([
    ["a rule it does not know", { rules: ["guessed"], unlisted: false }],
    ["no unlisted flag", { rules: [] }],
    ["no checks at all", undefined],
  ])("reads a row with %s as unavailable", (_case, checks) => {
    expect(readJobMatchReply(200, { ...matched, rows: [{ ...row, checks }] })).toEqual({
      ok: false,
      failure: "unavailable",
    });
  });

  it("keeps a piece of evidence that has no link (a personal project)", () => {
    const evidence = [{ ...row.evidence[0], href: null }];
    const reply = readJobMatchReply(200, { ...matched, rows: [{ ...row, evidence }] });
    expect(reply.ok && reply.value.outcome === "matched" && reply.value.rows[0]?.evidence).toEqual(
      evidence,
    );
  });

  it.each([
    ["no outcome", { rows: [] }],
    ["an unknown outcome", { outcome: "scored", score: 90 }],
    ["an unknown match level", { ...matched, rows: [{ ...row, match: "excellent" }] }],
    ["an unknown importance", { ...matched, rows: [{ ...row, importance: "high" }] }],
    [
      "a requirement over the length limit",
      { ...matched, rows: [{ ...row, text: "x".repeat(jobMatchLimits.maxRequirementLength + 1) }] },
    ],
    [
      "more rows than the route may send",
      { ...matched, rows: Array.from({ length: jobMatchLimits.maxRequirements + 1 }, () => row) },
    ],
    [
      "an unknown ownership",
      { ...matched, rows: [{ ...row, evidence: [{ ...row.evidence[0], ownership: "led" }] }] },
    ],
    ["not an object", "<html>"],
    ["nothing", null],
  ])("reads a 200 with %s as unavailable", (_case, body) => {
    expect(readJobMatchReply(200, body)).toEqual({ ok: false, failure: "unavailable" });
  });

  it("accepts exactly as many rows as the route may send", () => {
    const rows = Array.from({ length: jobMatchLimits.maxRequirements }, () => row);
    expect(readJobMatchReply(200, { ...matched, rows }).ok).toBe(true);
  });

  it.each([
    [429, jobMatchMessages.tooFast, "too-fast"],
    [429, jobMatchMessages.dailyLimit, "daily-limit"],
    [429, jobMatchMessages.globalLimit, "global-limit"],
    [400, jobMatchMessages.invalid, "invalid"],
    [413, jobMatchMessages.invalid, "invalid"],
    [502, jobMatchMessages.unavailable, "unavailable"],
    [503, jobMatchMessages.unavailable, "unavailable"],
  ] as const)("names a %i with the route's line as %s", (status, error, failure) => {
    expect(readJobMatchReply(status, { error })).toEqual({ ok: false, failure });
  });

  it.each([
    ["a guard's generic line", 403, { error: "Forbidden." }],
    [
      "the limiter's generic 503",
      503,
      { error: "The service is unavailable right now. Try again later." },
    ],
    ["a page that is not ours", 500, "<html>"],
    ["an empty body", 404, null],
    ["a line longer than any of ours", 429, { error: jobMatchMessages.tooFast.repeat(5) }],
  ])("reads %s as unavailable, never as its own sentence", (_case, status, body) => {
    expect(readJobMatchReply(status, body)).toEqual({ ok: false, failure: "unavailable" });
  });

  it("knows a line for every failure, each a different one", () => {
    const lines = Object.values(pageFailureLines);
    expect(new Set(lines).size).toBe(lines.length);
  });
});

/** A fetch that answers a refusal with the given status and JSON body. */
function answering(status: number, body: unknown) {
  return vi.fn<typeof fetch>(() => Promise.resolve(Response.json(body, { status })));
}

/** A response streamed as the route sends it: each chunk as given, so a line may arrive split. */
function streaming(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(body, {
    status: 200,
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8" },
  });
}

const line = (value: unknown) => `${JSON.stringify(value)}\n`;

/** A fetch whose answer is a stream of these chunks. */
function streamingFetch(chunks: string[]) {
  return vi.fn<typeof fetch>(() => Promise.resolve(streaming(chunks)));
}

const signal = () => new AbortController().signal;

describe("requestJobMatch", () => {
  it("posts the description as typed, as JSON, never cached, with the visitor's signal", async () => {
    const fetchImpl = streamingFetch([line({ result: matched })]);
    const own = new AbortController().signal;
    await requestJobMatch("  A job description\u200B ", own, { fetchImpl });
    expect(fetchImpl).toHaveBeenCalledWith("/api/job-match", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ description: "  A job description\u200B " }),
      cache: "no-store",
      signal: own,
    });
  });

  it("tells each stage as it comes, then returns the analysis", async () => {
    const onStage = vi.fn();
    const reply = await requestJobMatch("text", signal(), {
      onStage,
      fetchImpl: streamingFetch([
        line({ stage: "extracting" }),
        line({ stage: "matching" }),
        line({ result: matched }),
      ]),
    });
    expect(onStage.mock.calls).toEqual([["extracting"], ["matching"]]);
    expect(reply).toEqual({ ok: true, value: matched });
  });

  it("reads lines split across chunks, and several lines in one chunk", async () => {
    const whole = line({ stage: "extracting" }) + line({ result: matched });
    const onStage = vi.fn();
    const reply = await requestJobMatch("text", signal(), {
      onStage,
      fetchImpl: streamingFetch([whole.slice(0, 7), whole.slice(7, 40), whole.slice(40)]),
    });
    expect(onStage).toHaveBeenCalledExactlyOnceWith("extracting");
    expect(reply).toEqual({ ok: true, value: matched });
  });

  it("reads a character split across chunks", async () => {
    const text = line({ result: { ...matched, rows: [{ ...row, text: "Română și engleză" }] } });
    const bytes = new TextEncoder().encode(text);
    // Cut inside the two bytes of "ă".
    const cut = bytes.indexOf(0xc4) + 1;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, cut));
        controller.enqueue(bytes.slice(cut));
        controller.close();
      },
    });
    const reply = await requestJobMatch("text", signal(), {
      fetchImpl: vi.fn<typeof fetch>(() => Promise.resolve(new Response(body))),
    });
    expect(reply.ok && reply.value.outcome === "matched" && reply.value.rows[0]?.text).toBe(
      "Română și engleză",
    );
  });

  it("reads text that is not a job description from the stream", async () => {
    const reply = await requestJobMatch("text", signal(), {
      fetchImpl: streamingFetch([
        line({ stage: "extracting" }),
        line({ result: { outcome: "not-a-job-description" } }),
      ]),
    });
    expect(reply).toEqual({ ok: true, value: { outcome: "not-a-job-description" } });
  });

  it("reads a failure sent as the last line by the route's line", async () => {
    const reply = await requestJobMatch("text", signal(), {
      fetchImpl: streamingFetch([
        line({ stage: "extracting" }),
        line({ error: jobMatchMessages.unavailable }),
      ]),
    });
    expect(reply).toEqual({ ok: false, failure: "unavailable" });
  });

  it("never reads a line it does not know as its own sentence", async () => {
    const reply = await requestJobMatch("text", signal(), {
      fetchImpl: streamingFetch([line({ error: "Something the page did not write." })]),
    });
    expect(reply).toEqual({ ok: false, failure: "unavailable" });
  });

  it("skips a line of a kind it does not know yet, and an unknown stage", async () => {
    const onStage = vi.fn();
    const reply = await requestJobMatch("text", signal(), {
      onStage,
      fetchImpl: streamingFetch([
        line({ progress: 0.5 }),
        line({ stage: "thinking" }),
        "\n",
        line({ result: matched }),
      ]),
    });
    expect(onStage).not.toHaveBeenCalled();
    expect(reply).toEqual({ ok: true, value: matched });
  });

  it("reads a result that breaks the contract as unavailable", async () => {
    const reply = await requestJobMatch("text", signal(), {
      fetchImpl: streamingFetch([line({ result: { outcome: "scored", score: 90 } })]),
    });
    expect(reply).toEqual({ ok: false, failure: "unavailable" });
  });

  it.each([
    ["ends before its last line", [line({ stage: "extracting" })]],
    ["ends with a line cut off", [line({ stage: "extracting" }), '{"result":{"outc']],
    ["has a line that is not JSON", ["<html>Gateway timeout</html>\n"]],
    ["is empty", []],
  ])("reads a stream that %s as unavailable", async (_case, chunks) => {
    const reply = await requestJobMatch("text", signal(), { fetchImpl: streamingFetch(chunks) });
    expect(reply).toEqual({ ok: false, failure: "unavailable" });
  });

  it("stops reading a stream that grows past the limit", async () => {
    const reply = await requestJobMatch("text", signal(), {
      fetchImpl: streamingFetch([" ".repeat(maxStreamBytes), line({ result: matched })]),
    });
    expect(reply).toEqual({ ok: false, failure: "unavailable" });
  });

  it("names a refusal by the route's line", async () => {
    const reply = await requestJobMatch("text", signal(), {
      fetchImpl: answering(429, { error: jobMatchMessages.dailyLimit }),
    });
    expect(reply).toEqual({ ok: false, failure: "daily-limit" });
  });

  it("reads a network error as unavailable", async () => {
    const fetchImpl = vi.fn<typeof fetch>(() => Promise.reject(new TypeError("Failed to fetch")));
    const reply = await requestJobMatch("text", signal(), { fetchImpl });
    expect(reply).toEqual({ ok: false, failure: "unavailable" });
  });

  it("reads a refusal whose body is not JSON as unavailable", async () => {
    const fetchImpl = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response("<html>Gateway timeout</html>", { status: 504 })),
    );
    const reply = await requestJobMatch("text", signal(), { fetchImpl });
    expect(reply).toEqual({ ok: false, failure: "unavailable" });
  });

  it("reads a request cancelled while it was sent as aborted", async () => {
    const controller = new AbortController();
    const fetchImpl = vi.fn<typeof fetch>(() => {
      controller.abort();
      return Promise.reject(new DOMException("The operation was aborted.", "AbortError"));
    });
    const reply = await requestJobMatch("text", controller.signal, { fetchImpl });
    expect(reply).toEqual({ ok: false, failure: "aborted" });
  });

  it("reads a request cancelled while its stream was read as aborted, and tells no stage after it", async () => {
    const controller = new AbortController();
    const encoder = new TextEncoder();
    let pulls = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(stream) {
        pulls += 1;
        if (pulls === 1) {
          stream.enqueue(encoder.encode(line({ stage: "extracting" })));
          return;
        }
        controller.abort();
        stream.error(new DOMException("The operation was aborted.", "AbortError"));
      },
    });
    const onStage = vi.fn();
    const reply = await requestJobMatch("text", controller.signal, {
      onStage,
      fetchImpl: vi.fn<typeof fetch>(() => Promise.resolve(new Response(body))),
    });
    expect(reply).toEqual({ ok: false, failure: "aborted" });
    expect(onStage).toHaveBeenCalledExactlyOnceWith("extracting");
  });
});
