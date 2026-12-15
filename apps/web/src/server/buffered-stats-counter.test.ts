import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { createBufferedStatsCounter } = await import("./buffered-stats-counter");
const { statsTtlSeconds } = await import("./stats-store");

interface Write {
  key: string;
  fields: Record<string, number>;
  ttl: number;
}

/** A counter over a store that records its writes, on the fake clock; `waitUntil`'s promises are kept to await. */
function setup({ fail = false, maxWritesPerDay = 100 } = {}) {
  const writes: Write[] = [];
  const kept: Promise<unknown>[] = [];
  const reportError = vi.fn();
  const count = createBufferedStatsCounter({
    feature: "mcp",
    store: {
      increment(key, fields, ttl) {
        writes.push({ key, fields: { ...fields }, ttl });
        return fail ? Promise.reject(new Error("upstash down")) : Promise.resolve();
      },
    },
    environment: "production",
    now: () => new Date(),
    waitUntil: (promise) => kept.push(promise),
    reportError,
    windowMs: 20_000,
    maxWritesPerDay,
  });
  return { count, writes, kept, reportError };
}

/** Moves the clock and lets every timer and write that became due run. */
async function advance(ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-15T10:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

const key = "mcp:stats:production:2026-12-15";

describe("createBufferedStatsCounter", () => {
  it("writes the first count after a quiet time at once, in the background, with the 90-day expiry", async () => {
    const { count, writes, kept } = setup();
    count({ requests: 1 });
    expect(kept).toHaveLength(1);
    await advance(0);
    expect(writes).toEqual([{ key, fields: { requests: 1 }, ttl: statsTtlSeconds }]);
  });

  it("adds up what comes within the window and writes it once, when the window ends", async () => {
    const { count, writes, kept } = setup();
    count({ requests: 1 });
    await advance(0);
    for (let request = 0; request < 50; request += 1) {
      count({ requests: 1, "limited:gate": 1 });
    }
    count({ "tool:search_cv": 1 });
    // One write waits for the window's end: the flood asked for no other.
    expect(kept).toHaveLength(2);
    await advance(19_999);
    expect(writes).toHaveLength(1);
    await advance(1);
    expect(writes).toHaveLength(2);
    expect(writes[1]?.fields).toEqual({ requests: 50, "limited:gate": 50, "tool:search_cv": 1 });
  });

  it("writes at once again after a window with nothing to write", async () => {
    const { count, writes } = setup();
    count({ requests: 1 });
    await advance(30_000);
    count({ requests: 1 });
    await advance(0);
    expect(writes).toHaveLength(2);
  });

  it("keeps a count that arrives while a write is under way for the next write", async () => {
    let finish: () => void = () => undefined;
    const writes: Write[] = [];
    const count = createBufferedStatsCounter({
      feature: "mcp",
      store: {
        increment(key, fields, ttl) {
          writes.push({ key, fields: { ...fields }, ttl });
          return new Promise<void>((resolve) => {
            finish = resolve;
          });
        },
      },
      environment: "production",
      now: () => new Date(),
      waitUntil: () => undefined,
      reportError: () => undefined,
      windowMs: 20_000,
      maxWritesPerDay: 100,
    });
    count({ requests: 1 });
    await advance(0);
    count({ requests: 1 });
    finish();
    await advance(20_000);
    expect(writes.map((write) => write.fields)).toEqual([{ requests: 1 }, { requests: 1 }]);
  });

  it("puts each count in its own UTC day, so a write across midnight goes to both days", async () => {
    vi.setSystemTime(new Date("2026-12-15T23:59:50.000Z"));
    const { count, writes } = setup();
    count({ requests: 1 });
    await advance(0);
    count({ requests: 1 });
    await advance(15_000);
    count({ requests: 1 });
    await advance(5_000);
    expect(writes.map((write) => [write.key, write.fields])).toEqual([
      [key, { requests: 1 }],
      [key, { requests: 1 }],
      ["mcp:stats:production:2026-12-16", { requests: 1 }],
    ]);
  });

  it("stops writing past the day's writes, holds the fields and writes them with the next day's first", async () => {
    vi.setSystemTime(new Date("2026-12-15T23:58:00.000Z"));
    const { count, writes } = setup({ maxWritesPerDay: 2 });
    for (const _ of [1, 2, 3, 4]) {
      count({ requests: 1 });
      await advance(20_000);
    }
    expect(writes).toHaveLength(2);
    await advance(120_000);
    count({ requests: 1 });
    await advance(0);
    expect(writes.map((write) => [write.key, write.fields])).toEqual([
      [key, { requests: 1 }],
      [key, { requests: 1 }],
      [key, { requests: 2 }],
      ["mcp:stats:production:2026-12-16", { requests: 1 }],
    ]);
  });

  it("reports a failed write and drops it, never throwing, so the next write starts fresh", async () => {
    const { count, writes, kept, reportError } = setup({ fail: true });
    count({ requests: 1 });
    await advance(0);
    await expect(Promise.all(kept)).resolves.toBeDefined();
    expect(reportError).toHaveBeenCalledExactlyOnceWith(new Error("upstash down"));
    count({ requests: 1 });
    await advance(20_000);
    expect(writes.map((write) => write.fields)).toEqual([{ requests: 1 }, { requests: 1 }]);
  });

  it("reports a store that throws before it returns a promise", async () => {
    const reportError = vi.fn();
    const kept: Promise<unknown>[] = [];
    const count = createBufferedStatsCounter({
      feature: "mcp",
      store: {
        increment() {
          throw new Error("no client");
        },
      },
      environment: "production",
      now: () => new Date(),
      waitUntil: (promise) => kept.push(promise),
      reportError,
      windowMs: 20_000,
      maxWritesPerDay: 100,
    });
    expect(() => {
      count({ requests: 1 });
    }).not.toThrow();
    await advance(0);
    await Promise.all(kept);
    expect(reportError).toHaveBeenCalledExactlyOnceWith(new Error("no client"));
  });
});
