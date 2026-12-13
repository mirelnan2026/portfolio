import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { createChatStats, turnFields } = await import("./chat-stats");
const { statsTtlSeconds } = await import("./stats-store");

const turn = {
  outcome: "answered",
  sources: ["experience:sware", "skill:ngrx"],
  question: 2,
  steps: 3,
  durationMs: 4_200,
  inputTokens: 6_400,
  outputTokens: 410,
  costMicroUsd: 845,
} as const;

describe("turnFields", () => {
  it("counts the question, its outcome, its number, each chip, and sums its requests and time", () => {
    expect(turnFields(turn)).toEqual({
      turns: 1,
      "outcome:answered": 1,
      "question:2": 1,
      "source:experience:sware": 1,
      "source:skill:ngrx": 1,
      steps: 3,
      durationMs: 4_200,
      inputTokens: 6_400,
      outputTokens: 410,
      costMicroUsd: 845,
    });
  });

  it("counts a question whose visitor left only as abandoned, with its tokens and cost", () => {
    expect(
      turnFields({
        outcome: "abandoned",
        inputTokens: 3_000,
        outputTokens: 150,
        costMicroUsd: 375,
      }),
    ).toEqual({ abandoned: 1, inputTokens: 3_000, outputTokens: 150, costMicroUsd: 375 });
  });

  it.each([
    [0, "question:1"],
    [10, "question:10"],
    [14, "question:10"],
  ])("keeps the question number between 1 and 10 (%i)", (question, field) => {
    expect(turnFields({ ...turn, question })).toHaveProperty([field], 1);
  });

  it("adds no chip field for an answer without chips", () => {
    const fields = turnFields({ ...turn, outcome: "not-in-cv", sources: [] });
    expect(Object.keys(fields).filter((field) => field.startsWith("source:"))).toEqual([]);
    expect(fields).toHaveProperty(["outcome:not-in-cv"], 1);
  });
});

/** A store that records what it was asked, or fails. */
function fakeStore(failure?: Error) {
  const writes: { key: string; fields: Record<string, number>; ttl: number }[] = [];
  return {
    writes,
    store: {
      increment(key: string, fields: Readonly<Record<string, number>>, ttl: number) {
        writes.push({ key, fields: { ...fields }, ttl });
        return failure ? Promise.reject(failure) : Promise.resolve();
      },
    },
  };
}

function stats(store: ReturnType<typeof fakeStore>["store"]) {
  const pending: Promise<unknown>[] = [];
  const reportError = vi.fn();
  const counters = createChatStats({
    store,
    environment: "production",
    now: () => new Date("2026-12-01T10:00:00.000Z"),
    waitUntil: (promise) => pending.push(promise),
    reportError,
  });
  return { counters, pending, reportError };
}

describe("createChatStats", () => {
  it("writes a question's fields to the chat's hash for its day, with the 90-day expiry, in the background", async () => {
    const { store, writes } = fakeStore();
    const { counters, pending } = stats(store);
    counters.recordTurn(turn);
    expect(pending).toHaveLength(1);
    await Promise.all(pending);
    expect(writes).toEqual([
      { key: "chat:stats:production:2026-12-01", fields: turnFields(turn), ttl: statsTtlSeconds },
    ]);
  });

  it("counts a rate limit reached, by which limit", async () => {
    const { store, writes } = fakeStore();
    const { counters, pending } = stats(store);
    counters.recordLimit("minute");
    counters.recordLimit("day");
    counters.recordLimit("global");
    await Promise.all(pending);
    expect(writes.map((write) => write.fields)).toEqual([
      { "limited:minute": 1 },
      { "limited:day": 1 },
      { "limited:global": 1 },
    ]);
  });

  it("reports a failed write and never throws: counting must not cost an answer", async () => {
    const failure = new Error("Upstash is down");
    const { store } = fakeStore(failure);
    const { counters, pending, reportError } = stats(store);
    expect(() => {
      counters.recordTurn(turn);
    }).not.toThrow();
    await expect(Promise.all(pending)).resolves.toBeDefined();
    expect(reportError).toHaveBeenCalledExactlyOnceWith(failure);
  });
});
