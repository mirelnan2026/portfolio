import "server-only";

/** Counters are kept 90 days, then Redis deletes them: enough for trends, nothing kept for good. */
export const statsTtlSeconds = 90 * 24 * 60 * 60;

/** The features that keep daily counters, each under its own key prefix. */
export type StatsFeature = "chat" | "jobmatch" | "mcp";

/** The part of the Redis client the counters use: increments in one round trip, and the key's expiry. */
export interface StatsStore {
  increment(
    key: string,
    fields: Readonly<Record<string, number>>,
    ttlSeconds: number,
  ): Promise<void>;
}

/**
 * One hash per feature, environment and UTC day, so a preview's tests never mix with visitors (Upstash is shared by
 * production, previews and local runs): `chat:stats:production:2026-12-01`.
 */
export function statsKey(feature: StatsFeature, environment: string, day: Date): string {
  return `${feature}:stats:${environment}:${day.toISOString().slice(0, 10)}`;
}

export interface StatsCounterDeps {
  feature: StatsFeature;
  store: StatsStore;
  environment: string;
  now: () => Date;
  /** Keeps the function alive until the write is done (Vercel's `waitUntil`), so the response never waits for it. */
  waitUntil: (promise: Promise<unknown>) => void;
  reportError: (error: unknown) => void;
}

/**
 * Adds fields to today's hash of a feature. Every write runs after the response, and a failed one is reported, never
 * thrown: counting must not cost a visitor an answer. Numbers only: the callers decide the fields, never with text.
 */
export function createStatsCounter(deps: StatsCounterDeps) {
  return function count(fields: Readonly<Record<string, number>>): void {
    // Inside a promise, so a store that throws before it returns one (the Upstash client failing to start, say) is
    // reported like a failed write instead of escaping to the route after the visitor's answer was paid for.
    const key = statsKey(deps.feature, deps.environment, deps.now());
    const write = Promise.resolve()
      .then(() => deps.store.increment(key, fields, statsTtlSeconds))
      .catch((error: unknown) => {
        deps.reportError(error);
      });
    deps.waitUntil(write);
  };
}

/** The pipeline calls the store makes, so a test can stand in for Upstash. */
interface StatsPipeline {
  hincrby(key: string, field: string, increment: number): unknown;
  expire(key: string, seconds: number): unknown;
  exec(): Promise<unknown>;
}

/** The store on Upstash: every increment and the expiry in one pipeline, one HTTP request. */
export function redisStatsStore(redis: { pipeline(): StatsPipeline }): StatsStore {
  return {
    async increment(key, fields, ttlSeconds) {
      const pipeline = redis.pipeline();
      for (const [field, by] of Object.entries(fields)) {
        pipeline.hincrby(key, field, by);
      }
      // Set again on every write: the key lives 90 days after its day's last write, and never without an expiry.
      pipeline.expire(key, ttlSeconds);
      await pipeline.exec();
    },
  };
}
