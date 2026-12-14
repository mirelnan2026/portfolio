/**
 * Read-through cache for the repository ports, for the routes that read the CV at request time (the chat, job match
 * and the MCP server). The CV changes only through a reseed, which ships with a deploy, and a deploy starts new
 * instances, so a read is kept for the life of the instance: Neon is read once per instance and query instead of once
 * per request. Next's `"use cache"` is not used here: in a serverless route handler its in-memory entries are not
 * guaranteed to outlive the request (the pages keep it, since they are prerendered at build).
 */

export interface ReadCacheOptions {
  /**
   * Most results kept per method. A method's arguments can come from a visitor (`getBySlug` with any slug a tool
   * call or an MCP client sends), so the cache is bounded: past the limit the oldest result is dropped.
   */
  maxEntriesPerMethod?: number;
}

const defaultMaxEntriesPerMethod = 100;

/**
 * Wraps every method of every port so the same call with the same arguments reads once. Calls made while the first
 * read is in flight share it. A read that fails is not kept, so the next call reads again (a Neon error is never
 * cached). Each caller gets its own copy of the result, so a caller that changes it cannot change what the next
 * caller reads.
 */
export function cachedReads<R extends object>(ports: R, options: ReadCacheOptions = {}): R {
  const maxEntries = options.maxEntriesPerMethod ?? defaultMaxEntriesPerMethod;
  return Object.fromEntries(
    Object.entries(ports).map(([name, port]: [string, object]) => [
      name,
      cachedPort(port, maxEntries),
    ]),
  ) as R;
}

/** A port: an object whose methods all read and return a promise. */
function cachedPort(port: object, maxEntries: number): object {
  const wrapped: Record<string, unknown> = {};
  for (const [method, value] of Object.entries(port)) {
    wrapped[method] =
      typeof value === "function"
        ? cachedMethod(
            (...args: unknown[]) =>
              (value as (...a: unknown[]) => Promise<unknown>).apply(port, args),
            maxEntries,
          )
        : value;
  }
  return wrapped;
}

function cachedMethod(
  read: (...args: unknown[]) => Promise<unknown>,
  maxEntries: number,
): (...args: unknown[]) => Promise<unknown> {
  // A Map keeps insertion order, so its first key is the oldest result.
  const entries = new Map<string, Promise<unknown>>();
  return async (...args) => {
    const key = JSON.stringify(args);
    let pending = entries.get(key);
    if (pending === undefined) {
      pending = read(...args);
      entries.set(key, pending);
      if (entries.size > maxEntries) {
        const oldest = entries.keys().next().value;
        if (oldest !== undefined) entries.delete(oldest);
      }
      const stored = pending;
      stored.catch(() => {
        // Only this read's entry: a later read under the same key may already have replaced it.
        if (entries.get(key) === stored) entries.delete(key);
      });
    }
    return structuredClone(await pending);
  };
}
