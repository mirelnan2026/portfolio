import { jobMatchLimits } from "@mirelnan/ai";
import { describe, expect, it, vi } from "vitest";
import { readJobMatchReply, requestJobMatch } from "./client";
import type { JobMatchResponse, ResultRow } from "./contract";
import { jobMatchMessages, pageFailureLines } from "./messages";

const row: ResultRow = {
  text: "5+ years of React",
  kind: "technology",
  importance: "required",
  minMonths: 60,
  match: "partial",
  years: { asked: 60, shown: 48 },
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

/** A fetch that answers with the given status and body, recording what it was asked. */
function answering(status: number, body: unknown) {
  return vi.fn<typeof fetch>(() => Promise.resolve(Response.json(body, { status })));
}

describe("requestJobMatch", () => {
  it("posts the description as typed, as JSON, never cached, with the visitor's signal", async () => {
    const fetchImpl = answering(200, matched);
    const signal = new AbortController().signal;
    await requestJobMatch("  A job description​ ", signal, fetchImpl);
    expect(fetchImpl).toHaveBeenCalledWith("/api/job-match", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ description: "  A job description​ " }),
      cache: "no-store",
      signal,
    });
  });

  it("returns the analysis", async () => {
    const reply = await requestJobMatch(
      "text",
      new AbortController().signal,
      answering(200, matched),
    );
    expect(reply).toEqual({ ok: true, value: matched });
  });

  it("names a refusal by the route's line", async () => {
    const reply = await requestJobMatch(
      "text",
      new AbortController().signal,
      answering(429, { error: jobMatchMessages.dailyLimit }),
    );
    expect(reply).toEqual({ ok: false, failure: "daily-limit" });
  });

  it("reads a network error as unavailable", async () => {
    const fetchImpl = vi.fn<typeof fetch>(() => Promise.reject(new TypeError("Failed to fetch")));
    const reply = await requestJobMatch("text", new AbortController().signal, fetchImpl);
    expect(reply).toEqual({ ok: false, failure: "unavailable" });
  });

  it("reads a body that is not JSON as unavailable", async () => {
    const fetchImpl = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response("<html>Gateway timeout</html>", { status: 504 })),
    );
    const reply = await requestJobMatch("text", new AbortController().signal, fetchImpl);
    expect(reply).toEqual({ ok: false, failure: "unavailable" });
  });

  it("reads a request cancelled while it was sent as aborted", async () => {
    const controller = new AbortController();
    const fetchImpl = vi.fn<typeof fetch>(() => {
      controller.abort();
      return Promise.reject(new DOMException("The operation was aborted.", "AbortError"));
    });
    const reply = await requestJobMatch("text", controller.signal, fetchImpl);
    expect(reply).toEqual({ ok: false, failure: "aborted" });
  });

  it("reads a request cancelled while its body was read as aborted", async () => {
    const controller = new AbortController();
    const response = Response.json(matched);
    vi.spyOn(response, "json").mockImplementation(() => {
      controller.abort();
      return Promise.reject(new DOMException("The operation was aborted.", "AbortError"));
    });
    const fetchImpl = vi.fn<typeof fetch>(() => Promise.resolve(response));
    const reply = await requestJobMatch("text", controller.signal, fetchImpl);
    expect(reply).toEqual({ ok: false, failure: "aborted" });
  });
});
