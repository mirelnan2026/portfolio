import "server-only";
import { type StatsCounterDeps, statsKey, statsTtlSeconds } from "./stats-store";

export interface BufferedStatsCounterDeps extends StatsCounterDeps {
  /**
   * The shortest time between two writes of one instance. The write that ends a window waits for it in `waitUntil`,
   * so it must stay well under the route's `maxDuration`, or the platform stops the function before it writes.
   */
  windowMs: number;
  /** The most writes one instance makes in a UTC day; past it, the fields wait in memory for the next day. */
  maxWritesPerDay: number;
  /** Waits before a write; injected for the tests. */
  sleep?: (ms: number) => Promise<void>;
}

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * Adds fields to a feature's daily hash like `createStatsCounter`, but for a route whose requests are cheap and can
 * come in floods (MCP step 4b, owner decision 2026-12-15): the fields are added up in this instance's memory and
 * written at most once a window, so the Upstash commands they cost depend on time, never on the traffic, and refusals
 * can be counted for free. The first count after a quiet window is written at once; the ones that follow within the
 * window go with the write that ends it, which `waitUntil` keeps alive.
 *
 * Counts are a lower bound: an instance stopped before its write loses what it held, and a failed write is reported
 * and dropped, never retried. Each count keeps its own UTC day, so a write across midnight goes to both days' keys.
 */
export function createBufferedStatsCounter(deps: BufferedStatsCounterDeps) {
  const sleep = deps.sleep ?? wait;
  const pending = new Map<string, Record<string, number>>();
  let scheduled = false;
  let lastWrite = Number.NEGATIVE_INFINITY;
  let writesDay = "";
  let writes = 0;

  function write(): Promise<void> {
    scheduled = false;
    const now = deps.now();
    const day = now.toISOString().slice(0, 10);
    if (day !== writesDay) {
      writesDay = day;
      writes = 0;
    }
    // Over the day's writes, the fields stay here and go with the first write of the next day.
    if (writes >= deps.maxWritesPerDay || pending.size === 0) return Promise.resolve();
    writes += 1;
    lastWrite = now.getTime();
    // Taken out before the write starts, so a count that arrives meanwhile waits for the next one.
    const batch = [...pending];
    pending.clear();
    return Promise.all(
      batch.map(([key, fields]) =>
        // Inside a promise, so a store that throws before it returns one is reported like a failed write.
        Promise.resolve()
          .then(() => deps.store.increment(key, fields, statsTtlSeconds))
          .catch((error: unknown) => {
            deps.reportError(error);
          }),
      ),
    ).then(() => undefined);
  }

  return function count(fields: Readonly<Record<string, number>>): void {
    const now = deps.now();
    const key = statsKey(deps.feature, deps.environment, now);
    const held = pending.get(key) ?? {};
    for (const [field, by] of Object.entries(fields)) held[field] = (held[field] ?? 0) + by;
    pending.set(key, held);
    if (scheduled) return;
    scheduled = true;
    const delay = Math.max(0, lastWrite + deps.windowMs - now.getTime());
    deps.waitUntil(sleep(delay).then(write));
  };
}
