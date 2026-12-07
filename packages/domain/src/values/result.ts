/**
 * What a step that can fail in an expected way returns (ADR 0019, pattern 2): its value, or the name of why it gave
 * none. `failure` is always a name from a closed union (`"too-large"`, `"max-tokens"`), never a sentence: the name is
 * what the counters record, and the line a visitor reads comes from the feature's own table. Unexpected errors
 * (a missing configuration, a bug) still throw.
 */
export type Result<T, F extends string> = { ok: true; value: T } | { ok: false; failure: F };

/** A step that succeeded. */
export function ok<T>(value: T): { ok: true; value: T } {
  return { ok: true, value };
}

/**
 * A step that failed, by name. The name keeps its literal type (`F extends string`), so a step's failures stay a
 * closed union.
 */
export function fail<F extends string>(failure: F): { ok: false; failure: F } {
  return { ok: false, failure };
}
