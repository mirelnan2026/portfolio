import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { createStatsCounter, redisStatsStore, statsKey, statsTtlSeconds } =
  await import("./stats-store");

describe("statsKey", () => {
  it("keys a day by its feature, environment and UTC date", () => {
    expect(statsKey("chat", "production", new Date("2026-12-01T10:00:00.000Z"))).toBe(
      "chat:stats:production:2026-12-01",
    );
    expect(statsKey("jobmatch", "preview", new Date("2026-12-01T10:00:00.000Z"))).toBe(
      "jobmatch:stats:preview:2026-12-01",
    );
  });

  it("uses the UTC day, not the server's: 00:30 in Bucharest is still the day before", () => {
    expect(statsKey("chat", "preview", new Date("2026-12-01T22:30:00.000Z"))).toBe(
      "chat:stats:preview:2026-12-01",
    );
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

function counter(store: ReturnType<typeof fakeStore>["store"]) {
  const pending: Promise<unknown>[] = [];
  const reportError = vi.fn();
  const count = createStatsCounter({
    feature: "jobmatch",
    store,
    environment: "production",
    now: () => new Date("2026-12-01T10:00:00.000Z"),
    waitUntil: (promise) => pending.push(promise),
    reportError,
  });
  return { count, pending, reportError };
}

describe("createStatsCounter", () => {
  it("writes the fields to the feature's hash for the day, with the 90-day expiry, in the background", async () => {
    const { store, writes } = fakeStore();
    const { count, pending } = counter(store);
    count({ requests: 1, durationMs: 900 });
    expect(pending).toHaveLength(1);
    await Promise.all(pending);
    expect(writes).toEqual([
      {
        key: "jobmatch:stats:production:2026-12-01",
        fields: { requests: 1, durationMs: 900 },
        ttl: statsTtlSeconds,
      },
    ]);
    expect(statsTtlSeconds).toBe(7_776_000);
  });

  it("reports a failed write and never throws: counting must not cost an answer", async () => {
    const failure = new Error("Upstash is down");
    const { store } = fakeStore(failure);
    const { count, pending, reportError } = counter(store);
    expect(() => {
      count({ requests: 1 });
    }).not.toThrow();
    await expect(Promise.all(pending)).resolves.toBeDefined();
    expect(reportError).toHaveBeenCalledExactlyOnceWith(failure);
  });

  it("reports a store that throws before it returns a promise, and never throws either", async () => {
    const failure = new Error("Missing or invalid environment variables: UPSTASH_REDIS_REST_URL.");
    const store = {
      increment: () => {
        throw failure;
      },
    };
    const { count, pending, reportError } = counter(store);
    expect(() => {
      count({ requests: 1 });
    }).not.toThrow();
    await Promise.all(pending);
    expect(reportError).toHaveBeenCalledExactlyOnceWith(failure);
  });
});

describe("redisStatsStore", () => {
  it("sends every increment and then the expiry in one pipeline", async () => {
    const calls: unknown[][] = [];
    const exec = vi.fn(() => Promise.resolve([]));
    const pipeline = {
      hincrby: (...args: unknown[]) => calls.push(["hincrby", ...args]),
      expire: (...args: unknown[]) => calls.push(["expire", ...args]),
      exec,
    };
    const store = redisStatsStore({ pipeline: () => pipeline });
    await store.increment("chat:stats:preview:2026-12-01", { turns: 1, durationMs: 900 }, 60);
    expect(calls).toEqual([
      ["hincrby", "chat:stats:preview:2026-12-01", "turns", 1],
      ["hincrby", "chat:stats:preview:2026-12-01", "durationMs", 900],
      ["expire", "chat:stats:preview:2026-12-01", 60],
    ]);
    expect(exec).toHaveBeenCalledOnce();
  });
});
