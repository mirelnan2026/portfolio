import { afterEach, describe, expect, it, vi } from "vitest";
import { withinTime } from "./within-time";

afterEach(() => {
  vi.useRealTimers();
});

describe("withinTime", () => {
  it("returns what the load gives when it is on time", async () => {
    expect(await withinTime(() => Promise.resolve(42), 100, "The read")).toBe(42);
  });

  it("rejects with the load's own error", async () => {
    const failure = new Error("connection refused");
    await expect(withinTime(() => Promise.reject(failure), 100, "The read")).rejects.toBe(failure);
  });

  it("rejects once the time is up, naming what was slow", async () => {
    vi.useFakeTimers();
    const slow = withinTime(
      () => new Promise<never>(() => undefined),
      5_000,
      "Loading the evidence",
    );
    const check = expect(slow).rejects.toThrow("Loading the evidence took longer than 5000 ms");
    await vi.advanceTimersByTimeAsync(5_000);
    await check;
  });

  it("clears its timer when the load is on time, so nothing is left running", async () => {
    vi.useFakeTimers();
    await withinTime(() => Promise.resolve("ok"), 5_000, "The read");
    expect(vi.getTimerCount()).toBe(0);
  });
});
