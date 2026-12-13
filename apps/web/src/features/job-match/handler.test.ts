import type {
  BuiltEvidence,
  CheckedMatch,
  ExtractedRequirement,
  SentRequirement,
} from "@mirelnan/ai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { costMicroUsd } from "@/server/model-pricing";
import { jobMatchModel, type ExtractedDescription } from "./extract";
import type { AnalysisStats, JobMatchResponse, JobMatchStreamLine } from "./contract";
import { evidenceTimeoutMs, handleJobMatchRequest, type JobMatchHandlerDeps } from "./handler";
import { jobMatchMessages } from "./messages";
import type { JobMatchModel, ModelOutcome } from "./model";

const url = "https://mirelnan.dev/api/job-match";

/** A description long enough to pass the request's limits, with an invisible character the request removes. */
const description = `We are hiring a senior frontend engineer to build our video platform. ${"You will work with React and TypeScript. ".repeat(5)}`;

const post = (body: unknown = { description: `\u200B${description}` }, signal?: AbortSignal) =>
  new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });

const requirement = (overrides: Partial<ExtractedRequirement> = {}): ExtractedRequirement => ({
  text: "React",
  kind: "technology",
  importance: "required",
  minMonths: null,
  checkable: true,
  ...overrides,
});

const react = requirement();
const graphql = requirement({ text: "GraphQL", importance: "nice-to-have" });
const authorisation = requirement({
  text: "Work authorisation in the EU",
  kind: "logistics",
  checkable: false,
});

const extractUsage = { inputTokens: 1_500, outputTokens: 700 };
const matchUsage = { inputTokens: 9_000, outputTokens: 400 };

const extracted = (
  requirements: ExtractedRequirement[],
  overrides: Partial<ExtractedDescription> = {},
): ModelOutcome<ExtractedDescription, never> => ({
  usage: extractUsage,
  ok: true,
  value: { isJobDescription: true, requirements, atLimit: false, ...overrides },
});

const matched = (matches: CheckedMatch[]): ModelOutcome<CheckedMatch[], never> => ({
  usage: matchUsage,
  ok: true,
  value: matches,
});

const evidence: BuiltEvidence = {
  items: [
    { id: "skill:react", text: "React (frontend): used 4 years, in roles at JWP Connatix." },
    { id: "highlight:jwp-connatix:0", text: "JWP Connatix, owned: Built metering and billing." },
  ],
  skillMonths: new Map([["react", 48]]),
  careerMonths: 130,
  languageLevels: new Map(),
  degrees: new Map(),
  views: new Map([
    ["skill:react", { label: "React", context: "4 years", ownership: null }],
    [
      "highlight:jwp-connatix:0",
      {
        label: "Built metering and billing.",
        context: "JWP Connatix · 2023–2026",
        ownership: "owned",
      },
    ],
  ]),
};

/** A model that answers each call with what it is given, and records what it was sent. */
function fakeModel(
  extract: Awaited<ReturnType<JobMatchModel["extract"]>>,
  match: Awaited<ReturnType<JobMatchModel["match"]>> = matched([]),
) {
  return {
    extract: vi.fn((_description: string, _signal: AbortSignal) => Promise.resolve(extract)),
    match: vi.fn(
      (_sent: readonly SentRequirement[], _evidence: BuiltEvidence, _signal: AbortSignal) =>
        Promise.resolve(match),
    ),
  };
}

function deps(model: ReturnType<typeof fakeModel>, overrides: Partial<JobMatchHandlerDeps> = {}) {
  const recorded: AnalysisStats[] = [];
  let reads = 0;
  const all = {
    model,
    loadEvidence: vi.fn((_month: string) => Promise.resolve(evidence)),
    // The first reading is the start; every later one is 1.2 s after it, so the analysis takes exactly that.
    now: () => new Date(Date.UTC(2026, 11, 7, 10, 0, 0) + (reads++ === 0 ? 0 : 1_200)),
    reportError: vi.fn(),
    record: (stats: AnalysisStats) => {
      recorded.push(stats);
    },
    ...overrides,
  };
  return { deps: all, recorded };
}

/**
 * Runs the handler and reads its answer to the end, as the page does: the stream's lines (the counters and the log
 * line are written when it ends), or the plain JSON body of a refusal.
 */
async function handle(request: Request, all: JobMatchHandlerDeps) {
  const response = await handleJobMatchRequest(request, all);
  const text = await response.text();
  const streamed =
    response.headers.get("content-type")?.startsWith("application/x-ndjson") ?? false;
  const lines = streamed
    ? text
        .split("\n")
        .filter((line) => line !== "")
        .map((line) => JSON.parse(line) as JobMatchStreamLine)
    : [];
  return {
    status: response.status,
    headers: response.headers,
    lines,
    last: lines.at(-1),
    body: streamed ? undefined : (JSON.parse(text) as unknown),
  };
}

let logged: string[] = [];
beforeEach(() => {
  logged = [];
  vi.spyOn(console, "info").mockImplementation((line: string) => {
    logged.push(line);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const bothCost = {
  inputTokens: extractUsage.inputTokens + matchUsage.inputTokens,
  outputTokens: extractUsage.outputTokens + matchUsage.outputTokens,
};

describe("handleJobMatchRequest, an analysis", () => {
  const model = () =>
    fakeModel(
      extracted([react, authorisation, graphql]),
      matched([
        {
          requirementId: "r1",
          match: "strong",
          evidenceIds: ["highlight:jwp-connatix:0", "skill:react"],
          years: null,
          similarTo: [],
          rules: ["named-skill"],
          namedSkills: ["react"],
          unlisted: false,
        },
        {
          requirementId: "r2",
          match: "missing",
          evidenceIds: [],
          years: null,
          similarTo: [],
          rules: [],
          namedSkills: [],
          unlisted: true,
        },
      ]),
    );

  it("answers with the rows in the description's order, their evidence as the page shows it, and what is left for the interview", async () => {
    const { deps: all } = deps(model());
    const response = await handle(post(), all);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-type")).toBe("application/x-ndjson; charset=utf-8");
    expect(response.lines.slice(0, -1)).toEqual([{ stage: "extracting" }, { stage: "matching" }]);
    expect(response.last).toEqual({
      result: {
        outcome: "matched",
        atLimit: false,
        rows: [
          {
            text: "React",
            kind: "technology",
            importance: "required",
            minMonths: null,
            match: "strong",
            years: null,
            similarTo: [],
            checks: { rules: ["named-skill"], unlisted: false },
            evidence: [
              {
                id: "highlight:jwp-connatix:0",
                label: "Built metering and billing.",
                context: "JWP Connatix · 2023–2026",
                ownership: "owned",
                href: "/#experience-jwp-connatix",
              },
              {
                id: "skill:react",
                label: "React",
                context: "4 years",
                ownership: null,
                href: "/?skill=react#skills",
              },
            ],
          },
          {
            text: "GraphQL",
            kind: "technology",
            importance: "nice-to-have",
            minMonths: null,
            match: "missing",
            years: null,
            similarTo: [],
            checks: { rules: [], unlisted: true },
            evidence: [],
          },
        ],
        forInterview: [
          { text: "Work authorisation in the EU", kind: "logistics", importance: "required" },
        ],
      } satisfies JobMatchResponse,
    });
  });

  it("gives extract the cleaned description and the visitor's signal", async () => {
    const fake = model();
    const controller = new AbortController();
    await handle(post(undefined, controller.signal), deps(fake).deps);
    expect(fake.extract).toHaveBeenCalledOnce();
    const [sentDescription, signal] = fake.extract.mock.calls[0] ?? [];
    expect(sentDescription).toBe(description.trim());
    expect(signal?.aborted).toBe(false);
  });

  it("sends match only the checkable requirements, with ids, and the evidence for the current month", async () => {
    const fake = model();
    const { deps: all } = deps(fake);
    await handle(post(), all);
    expect(all.loadEvidence).toHaveBeenCalledExactlyOnceWith("2026-12");
    const [sent, sentEvidence] = fake.match.mock.calls[0] ?? [];
    expect(sent).toEqual([
      { id: "r1", requirement: react },
      { id: "r2", requirement: graphql },
    ]);
    expect(sentEvidence).toBe(evidence);
  });

  it("counts the analysis: its requirements by kind, label and match, its evidence, both calls' cost and its time", async () => {
    const { deps: all, recorded } = deps(model());
    await handle(post(), all);
    expect(recorded).toEqual([
      {
        outcome: "matched",
        inputChars: description.trim().length,
        durationMs: 1_200,
        extractMs: 0,
        matchMs: 0,
        atLimit: false,
        requirements: [
          {
            kind: "technology",
            importance: "required",
            checkable: true,
            match: "strong",
            evidenceIds: ["highlight:jwp-connatix:0", "skill:react"],
            rules: ["named-skill"],
            unlisted: false,
            namedSkills: ["react"],
          },
          {
            kind: "technology",
            importance: "nice-to-have",
            checkable: true,
            match: "missing",
            evidenceIds: [],
            rules: [],
            unlisted: true,
            namedSkills: [],
          },
          {
            kind: "logistics",
            importance: "required",
            checkable: false,
            match: null,
            evidenceIds: [],
            rules: [],
            unlisted: false,
            namedSkills: [],
          },
        ],
        ...bothCost,
        costMicroUsd: costMicroUsd(jobMatchModel, bothCost),
      },
    ]);
  });

  it("logs one line with counts, time and cost, and none of the description's words", async () => {
    await handle(post(), deps(model()).deps);
    expect(logged).toHaveLength(1);
    expect(JSON.parse(logged[0] ?? "")).toEqual({
      event: "job_match",
      outcome: "matched",
      failure: null,
      requirements: 3,
      atLimit: false,
      durationMs: 1_200,
      extractMs: 0,
      matchMs: 0,
      ...bothCost,
      costMicroUsd: costMicroUsd(jobMatchModel, bothCost),
    });
    expect(logged[0]).not.toMatch(/React|frontend|authorisation/i);
  });

  it("passes on that the list was at the limit", async () => {
    const fake = fakeModel(
      extracted([react], { atLimit: true }),
      matched([
        {
          requirementId: "r1",
          match: "missing",
          evidenceIds: [],
          years: null,
          similarTo: [],
          rules: [],
          namedSkills: [],
          unlisted: false,
        },
      ]),
    );
    const { deps: all, recorded } = deps(fake);
    const { last } = await handle(post(), all);
    expect(last).toMatchObject({ result: { outcome: "matched", atLimit: true } });
    expect(recorded[0]).toMatchObject({ outcome: "matched", atLimit: true });
  });
});

describe("handleJobMatchRequest, no second call", () => {
  it("answers text that is not a job description without calling match, the evidence read alongside but unused", async () => {
    const fake = fakeModel(extracted([], { isJobDescription: false }));
    const { deps: all, recorded } = deps(fake);
    const response = await handle(post(), all);
    expect(response.status).toBe(200);
    // No second call, so no matching stage.
    expect(response.lines).toEqual([
      { stage: "extracting" },
      { result: { outcome: "not-a-job-description" } },
    ]);
    // Started alongside extract, before anyone knew it would not be needed.
    expect(all.loadEvidence).toHaveBeenCalledOnce();
    expect(fake.match).not.toHaveBeenCalled();
    expect(recorded[0]).toEqual({
      outcome: "not-a-job-description",
      inputChars: description.trim().length,
      durationMs: 1_200,
      extractMs: 0,
      matchMs: null,
      ...extractUsage,
      costMicroUsd: costMicroUsd(jobMatchModel, extractUsage),
    });
  });

  it("leaves every requirement for the interview when none is checkable, with no match", async () => {
    const fake = fakeModel(extracted([authorisation]));
    const { deps: all } = deps(fake);
    expect((await handle(post(), all)).lines).toEqual([
      { stage: "extracting" },
      {
        result: {
          outcome: "matched",
          atLimit: false,
          rows: [],
          forInterview: [
            { text: "Work authorisation in the EU", kind: "logistics", importance: "required" },
          ],
        },
      },
    ]);
    expect(fake.match).not.toHaveBeenCalled();
  });

  // The read starts alongside extract, so it can fail for an analysis that never needed it: that is nobody's problem.
  it.each([
    [
      "text that is not a job description",
      extracted([], { isJobDescription: false }),
      "not-a-job-description",
    ],
    ["a description with nothing checkable", extracted([authorisation]), "matched"],
    [
      "an extract that failed",
      { usage: extractUsage, ok: false, failure: "max-tokens" } as const,
      "failed",
    ],
  ])(
    "reports nothing when the evidence cannot be read for %s, and calls no match",
    async (_name, extract, outcome) => {
      const fake = fakeModel(extract);
      const { deps: all, recorded } = deps(fake, {
        loadEvidence: () => Promise.reject(new Error("connection refused")),
      });
      await handle(post(), all);
      expect(all.reportError).not.toHaveBeenCalled();
      expect(fake.match).not.toHaveBeenCalled();
      expect(recorded[0]?.outcome).toBe(outcome);
    },
  );

  it("leaves no unhandled rejection when the unused evidence read fails after the answer", async () => {
    const unhandled: unknown[] = [];
    const listener = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", listener);
    try {
      let breakRead: (error: Error) => void = () => undefined;
      const fake = fakeModel(extracted([], { isJobDescription: false }));
      const { deps: all } = deps(fake, {
        loadEvidence: () =>
          new Promise<never>((_resolve, reject) => {
            breakRead = reject;
          }),
      });
      expect((await handle(post(), all)).last).toEqual({
        result: { outcome: "not-a-job-description" },
      });
      breakRead(new Error("connection reset"));
      // Node reports an unhandled rejection after the microtasks run out: a macrotask is past that point.
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(unhandled).toEqual([]);
      expect(all.reportError).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", listener);
    }
  });

  it("answers a job description with no requirements with an empty result", async () => {
    const fake = fakeModel(extracted([]));
    expect((await handle(post(), deps(fake).deps)).last).toEqual({
      result: { outcome: "matched", atLimit: false, rows: [], forInterview: [] },
    });
  });
});

describe("handleJobMatchRequest, a refused request", () => {
  it.each([
    ["too short", { description: "React" }, 400, "request:too-short"],
    ["not a description", { text: description }, 400, "request:invalid"],
    ["too long", { description: "a".repeat(10_001) }, 400, "request:too-long"],
  ] as const)(
    "refuses a request %s before any call, and counts it",
    async (_name, body, status, failure) => {
      const fake = fakeModel(extracted([react]));
      const { deps: all, recorded } = deps(fake);
      const response = await handle(post(body), all);
      expect(response.status).toBe(status);
      // A refusal is plain JSON, never a stream: the page reads it as before.
      expect(response.body).toEqual({ error: jobMatchMessages.invalid });
      expect(fake.extract).not.toHaveBeenCalled();
      // The read starts only once the request passed: a refused one never touches the database.
      expect(all.loadEvidence).not.toHaveBeenCalled();
      expect(recorded[0]).toMatchObject({
        outcome: "failed",
        failure,
        inputTokens: 0,
        costMicroUsd: 0,
      });
    },
  );

  it("refuses a body over 48 KB with 413", async () => {
    const response = await handle(
      post({ description: "a".repeat(50 * 1024) }),
      deps(fakeModel(extracted([react]))).deps,
    );
    expect(response.status).toBe(413);
  });

  it("answers a body whose upload broke off, instead of throwing, and counts it", async () => {
    const fake = fakeModel(extracted([react]));
    const { deps: all, recorded } = deps(fake);
    const response = await handle(brokenUpload(), all);
    expect(response.status).toBe(400);
    expect(fake.extract).not.toHaveBeenCalled();
    expect(all.loadEvidence).not.toHaveBeenCalled();
    expect(recorded).toEqual([
      expect.objectContaining({ outcome: "failed", failure: "request:unreadable" }),
    ]);
  });

  it("counts an upload that broke off because the visitor left as abandoned, not failed", async () => {
    const controller = new AbortController();
    controller.abort();
    const { deps: all, recorded } = deps(fakeModel(extracted([react])));
    await handle(brokenUpload(controller.signal), all);
    expect(recorded).toEqual([expect.objectContaining({ outcome: "abandoned" })]);
    expect(all.reportError).not.toHaveBeenCalled();
  });
});

/** A request whose upload breaks off after its first chunk, as when the client drops the connection. */
function brokenUpload(signal?: AbortSignal): Request {
  let pulls = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulls += 1;
      if (pulls === 1) controller.enqueue(new TextEncoder().encode('{"description":"We are'));
      else controller.error(new TypeError("terminated"));
    },
  });
  return new Request(url, { method: "POST", body, duplex: "half", signal } as RequestInit);
}

describe("handleJobMatchRequest, a failed step", () => {
  it("names an extract failure, answers with one generic line, and still counts its cost", async () => {
    const fake = fakeModel({ usage: extractUsage, ok: false, failure: "max-tokens" });
    const { deps: all, recorded } = deps(fake);
    const response = await handle(post(), all);
    // The status left with the first line; the failure is the last line, the same generic one.
    expect(response.status).toBe(200);
    expect(response.lines).toEqual([
      { stage: "extracting" },
      { error: jobMatchMessages.unavailable },
    ]);
    expect(fake.match).not.toHaveBeenCalled();
    expect(recorded[0]).toMatchObject({
      outcome: "failed",
      failure: "extract:max-tokens",
      ...extractUsage,
      costMicroUsd: costMicroUsd(jobMatchModel, extractUsage),
    });
    expect(JSON.parse(logged[0] ?? "")).toMatchObject({
      outcome: "failed",
      failure: "extract:max-tokens",
    });
  });

  it("names a match failure, and counts both calls' cost", async () => {
    const fake = fakeModel(extracted([react]), {
      usage: matchUsage,
      ok: false,
      failure: "unknown-evidence",
    });
    const { deps: all, recorded } = deps(fake);
    const response = await handle(post(), all);
    expect(response.last).toEqual({ error: jobMatchMessages.unavailable });
    expect(recorded[0]).toMatchObject({
      outcome: "failed",
      failure: "match:unknown-evidence",
      ...bothCost,
    });
  });

  it("names evidence that cannot be read, reports it, and never calls match", async () => {
    const failure = new Error("connection refused");
    const fake = fakeModel(extracted([react]));
    const { deps: all, recorded } = deps(fake, { loadEvidence: () => Promise.reject(failure) });
    const response = await handle(post(), all);
    expect(response.last).toEqual({ error: jobMatchMessages.unavailable });
    expect(all.reportError).toHaveBeenCalledExactlyOnceWith(failure);
    expect(fake.match).not.toHaveBeenCalled();
    expect(recorded[0]).toMatchObject({ outcome: "failed", failure: "evidence:unavailable" });
  });

  it("gives up on evidence slower than its limit, and reports it", async () => {
    vi.useFakeTimers();
    const fake = fakeModel(extracted([react]));
    const { deps: all, recorded } = deps(fake, {
      loadEvidence: () => new Promise<never>(() => undefined),
    });
    const pending = handle(post(), all);
    await vi.advanceTimersByTimeAsync(evidenceTimeoutMs);
    expect((await pending).last).toEqual({ error: jobMatchMessages.unavailable });
    expect(recorded[0]).toMatchObject({ outcome: "failed", failure: "evidence:unavailable" });
    expect(all.reportError).toHaveBeenCalledExactlyOnceWith(
      new Error(`Loading the job match evidence took longer than ${String(evidenceTimeoutMs)} ms`),
    );
    expect(fake.match).not.toHaveBeenCalled();
  });

  it("counts the evidence's limit from when the read starts, alongside extract, not from when extract ends", async () => {
    vi.useFakeTimers();
    const fake = fakeModel(extracted([react]));
    fake.extract.mockImplementation(
      () =>
        new Promise((resolve) => {
          setTimeout(() => {
            resolve(extracted([react]));
          }, 6_000);
        }),
    );
    const { deps: all, recorded } = deps(fake, {
      loadEvidence: () => new Promise<never>(() => undefined),
    });
    let done = false;
    const pending = handle(post(), all).finally(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(evidenceTimeoutMs - 1);
    expect(done).toBe(false);
    // 6 s of extract and 4 s of waiting, not 6 + 10.
    await vi.advanceTimersByTimeAsync(1);
    expect((await pending).last).toEqual({ error: jobMatchMessages.unavailable });
    expect(recorded[0]).toMatchObject({ outcome: "failed", failure: "evidence:unavailable" });
  });

  it("waits for evidence slower than extract but within its limit, then matches against it", async () => {
    vi.useFakeTimers();
    const fake = fakeModel(
      extracted([react]),
      matched([
        {
          requirementId: "r1",
          match: "strong",
          evidenceIds: ["skill:react"],
          years: null,
          similarTo: [],
          rules: [],
          namedSkills: [],
          unlisted: false,
        },
      ]),
    );
    const { deps: all, recorded } = deps(fake, {
      loadEvidence: () =>
        new Promise((resolve) => {
          setTimeout(() => {
            resolve(evidence);
          }, evidenceTimeoutMs - 1);
        }),
    });
    const pending = handle(post(), all);
    await vi.advanceTimersByTimeAsync(evidenceTimeoutMs - 1);
    const { last } = await pending;
    expect(fake.match.mock.calls[0]?.[1]).toBe(evidence);
    expect(last).toMatchObject({ result: { outcome: "matched", rows: [{ match: "strong" }] } });
    expect(recorded[0]?.outcome).toBe("matched");
    expect(all.reportError).not.toHaveBeenCalled();
  });
});

describe("handleJobMatchRequest, a visitor who leaves", () => {
  it("counts a call cancelled in flight as abandoned, with what was spent, not as failed", async () => {
    const controller = new AbortController();
    const fake = fakeModel(extracted([react]));
    fake.match.mockImplementation(() => {
      controller.abort();
      return Promise.resolve({
        usage: { inputTokens: 0, outputTokens: 0 },
        ok: false,
        failure: "aborted",
      });
    });
    const { deps: all, recorded } = deps(fake);
    await handle(post(undefined, controller.signal), all);
    expect(recorded).toEqual([
      {
        outcome: "abandoned",
        ...extractUsage,
        costMicroUsd: costMicroUsd(jobMatchModel, extractUsage),
      },
    ]);
    expect(all.reportError).not.toHaveBeenCalled();
  });

  it("never counts a call's own aborted as a failure, even before the request's signal says so", async () => {
    const fake = fakeModel({ usage: extractUsage, ok: false, failure: "aborted" });
    const { deps: all, recorded } = deps(fake);
    await handle(post(), all);
    expect(recorded[0]?.outcome).toBe("abandoned");
  });

  it("starts no second call when the visitor left during the first", async () => {
    const controller = new AbortController();
    const fake = fakeModel(extracted([react]));
    fake.extract.mockImplementation(() => {
      controller.abort();
      return Promise.resolve(extracted([react]));
    });
    const { deps: all, recorded } = deps(fake);
    await handle(post(undefined, controller.signal), all);
    expect(fake.match).not.toHaveBeenCalled();
    expect(recorded[0]?.outcome).toBe("abandoned");
    // The read had started alongside extract; it ends in the background, unused and unreported.
    expect(all.reportError).not.toHaveBeenCalled();
  });

  it("starts no match when the visitor left while the evidence loaded", async () => {
    const controller = new AbortController();
    const fake = fakeModel(extracted([react]));
    // The read ends after extract (a timer runs after every pending promise), and the visitor leaves meanwhile.
    const { deps: all, recorded } = deps(fake, {
      loadEvidence: () =>
        new Promise((resolve) => {
          setTimeout(() => {
            controller.abort();
            resolve(evidence);
          }, 0);
        }),
    });
    await handle(post(undefined, controller.signal), all);
    expect(fake.match).not.toHaveBeenCalled();
    expect(recorded[0]?.outcome).toBe("abandoned");
  });

  it("counts a result nobody waited for as abandoned", async () => {
    const controller = new AbortController();
    const fake = fakeModel(extracted([], { isJobDescription: false }));
    fake.extract.mockImplementation(() => {
      controller.abort();
      return Promise.resolve(extracted([], { isJobDescription: false }));
    });
    const { deps: all, recorded } = deps(fake);
    await handle(post(undefined, controller.signal), all);
    expect(recorded[0]?.outcome).toBe("abandoned");
  });
});

describe("handleJobMatchRequest, the stream", () => {
  it("counts each call's time apart from the whole, the wait for the evidence in neither", async () => {
    // A clock that follows the fake timers: extract takes 4 s, the evidence arrives 200 ms after it, match takes 9 s.
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 7) });
    const after = <T>(ms: number, value: T) =>
      new Promise<T>((resolve) => {
        setTimeout(() => {
          resolve(value);
        }, ms);
      });
    const fake = fakeModel(extracted([react]));
    fake.extract.mockImplementation(() => after(4_000, extracted([react])));
    fake.match.mockImplementation(() =>
      after(
        9_000,
        matched([
          {
            requirementId: "r1",
            match: "strong",
            evidenceIds: ["skill:react"],
            years: null,
            similarTo: [],
            rules: [],
            namedSkills: [],
            unlisted: false,
          },
        ]),
      ),
    );
    const { deps: all, recorded } = deps(fake, {
      now: () => new Date(),
      loadEvidence: () => after(4_200, evidence),
    });
    const pending = handle(post(), all);
    await vi.advanceTimersByTimeAsync(13_200);
    await pending;
    expect(recorded[0]).toMatchObject({ durationMs: 13_200, extractMs: 4_000, matchMs: 9_000 });
    expect(JSON.parse(logged[0] ?? "")).toMatchObject({
      durationMs: 13_200,
      extractMs: 4_000,
      matchMs: 9_000,
    });
  });

  it("sends the first stage before extract answers, so the page can show it while it waits", async () => {
    let answer: (outcome: Awaited<ReturnType<JobMatchModel["extract"]>>) => void = () => undefined;
    const fake = fakeModel(extracted([react]));
    fake.extract.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    const response = await handleJobMatchRequest(post(), deps(fake).deps);
    const reader = response.body?.getReader();
    const first = await reader?.read();
    expect(new TextDecoder().decode(first?.value)).toBe('{"stage":"extracting"}\n');
    expect(fake.extract).toHaveBeenCalledOnce();
    answer(extracted([], { isJobDescription: false }));
    await reader?.cancel();
  });

  it("reports a step that throws, answers the generic line and counts it as internal", async () => {
    const failure = new Error("unexpected");
    const fake = fakeModel(extracted([react]));
    fake.extract.mockImplementation(() => Promise.reject(failure));
    const { deps: all, recorded } = deps(fake);
    const response = await handle(post(), all);
    expect(response.last).toEqual({ error: jobMatchMessages.unavailable });
    expect(all.reportError).toHaveBeenCalledExactlyOnceWith(failure);
    expect(recorded[0]).toMatchObject({ outcome: "failed", failure: "internal" });
  });

  it("finishes and counts the analysis when the page stops reading in the middle", async () => {
    let answer: (outcome: Awaited<ReturnType<JobMatchModel["extract"]>>) => void = () => undefined;
    const fake = fakeModel(extracted([react]));
    fake.extract.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    fake.match.mockResolvedValue(
      matched([
        {
          requirementId: "r1",
          match: "strong",
          evidenceIds: ["skill:react"],
          years: null,
          similarTo: [],
          rules: [],
          namedSkills: [],
          unlisted: false,
        },
      ]),
    );
    const { deps: all, recorded } = deps(fake);
    const response = await handleJobMatchRequest(post(), all);
    await response.body?.cancel();
    // The matching stage and the last line are sent to a stream nobody reads any more.
    answer(extracted([react]));
    await vi.waitFor(() => {
      expect(recorded).toHaveLength(1);
    });
    expect(recorded[0]?.outcome).toBe("matched");
    expect(all.reportError).not.toHaveBeenCalled();
    expect(logged).toHaveLength(1);
  });

  // Code review, 2026-12-08: a throw after the analysis left the stream open (the page waited until the function's
  // time ran out) and was reported nowhere.
  it("still sends the result when counting it throws, and reports the error", async () => {
    const failure = new Error("counter broke");
    const fake = fakeModel(
      extracted([react]),
      matched([
        {
          requirementId: "r1",
          match: "strong",
          evidenceIds: ["skill:react"],
          years: null,
          similarTo: [],
          rules: [],
          namedSkills: [],
          unlisted: false,
        },
      ]),
    );
    const { deps: all } = deps(fake, {
      record: () => {
        throw failure;
      },
    });
    const response = await handle(post(), all);
    expect(response.last).toMatchObject({ result: { outcome: "matched" } });
    expect(all.reportError).toHaveBeenCalledExactlyOnceWith(failure);
  });

  it("ends the stream with the generic line when shaping the result throws, and reports it", async () => {
    const failure = new Error("cannot shape");
    // Read only by the response, once the analysis is over and counted.
    const broken = {
      ...react,
      get minMonths(): never {
        throw failure;
      },
    } as ExtractedRequirement;
    const fake = fakeModel(
      extracted([broken]),
      matched([
        {
          requirementId: "r1",
          match: "strong",
          evidenceIds: ["skill:react"],
          years: null,
          similarTo: [],
          rules: [],
          namedSkills: [],
          unlisted: false,
        },
      ]),
    );
    const { deps: all, recorded } = deps(fake);
    const response = await handle(post(), all);
    expect(response.last).toEqual({ error: jobMatchMessages.unavailable });
    expect(all.reportError).toHaveBeenCalledExactlyOnceWith(failure);
    expect(recorded[0]?.outcome).toBe("matched");
  });
});
