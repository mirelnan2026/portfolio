import { retryAfterSeconds, tooManyRequests } from "@/lib/rate-limit";

export interface InstanceGatePolicy {
  /** How many requests one server instance lets through in a window, every client together. */
  requests: number;
  windowMs: number;
  /** The clock, injected for the tests. */
  now?: () => number;
}

/**
 * A limit kept in this server instance's memory, checked before any limit kept in Upstash. A flood of requests from
 * many addresses is turned away here without a single Upstash command, so it cannot use up the commands the chat and
 * job match share; it is not a limit per client and not exact across instances (each instance counts its own). A fixed
 * window: the count starts again when the window ends.
 */
export function createInstanceGate({
  requests,
  windowMs,
  now = Date.now,
}: InstanceGatePolicy): (request: Request) => Response | null {
  let windowEnd = 0;
  let count = 0;
  // Synchronous, so it is a `Guard` that never waits.
  return () => {
    const time = now();
    if (time >= windowEnd) {
      windowEnd = time + windowMs;
      count = 0;
    }
    if (count >= requests) return tooManyRequests(retryAfterSeconds(windowEnd, time));
    count += 1;
    return null;
  };
}
