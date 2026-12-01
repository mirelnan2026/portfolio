/** Seconds until the window resets: Retry-After takes whole seconds, so round up, and never say 0. */
export function retryAfterSeconds(resetAt: number, now: number): number {
  return Math.max(1, Math.ceil((resetAt - now) / 1000));
}

/** The line for a client over a limit that has none of its own. */
export const tooManyRequestsLine = "Too many requests. Try again later.";

/**
 * The answer to a client over its limit: the limit's own line (generic unless the route gives one), the time to wait,
 * never cached. Retry-After stays a header for clients that read it; a line never states a time, because a
 * sliding window's reset is only an estimate.
 */
export function tooManyRequests(retryAfter: number, line: string = tooManyRequestsLine): Response {
  return Response.json(
    { error: line },
    { status: 429, headers: { "Retry-After": String(retryAfter), "Cache-Control": "no-store" } },
  );
}

/** The answer when the limiter cannot decide in time: generic, so it does not say which service is down. */
export function rateLimitUnavailable(): Response {
  return Response.json(
    { error: "The service is unavailable right now. Try again later." },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}
