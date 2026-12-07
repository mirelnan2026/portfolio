import "server-only";
import { type Duration, Ratelimit } from "@upstash/ratelimit";
import { ipAddress, waitUntil } from "@vercel/functions";
import { rateLimitUnavailable, retryAfterSeconds, tooManyRequests } from "@/lib/rate-limit";
import { upstashRedis } from "./upstash";

export interface RateLimitPolicy {
  /** Part of the Redis key, so each route counts on its own. */
  name: string;
  /**
   * How many requests a window allows. A function is called once, on the first request, so a limit that comes from
   * an environment variable is read at request time, never at build; if it throws, the request fails (500), closed.
   */
  requests: number | (() => number);
  window: Duration;
  /** How long to wait for Upstash, in milliseconds (the library's default is 5 s). */
  timeout?: number;
  /** When Upstash does not answer in time: let the request through, or refuse it with a 503. */
  onTimeout?: "allow" | "deny";
  /** The line a client over this limit reads, so it knows which limit it hit; generic when left out. */
  message?: string;
  /**
   * Who shares the allowance: each client IP (the default), or every visitor together, one counter per environment
   * (`VERCEL_ENV`), because production, previews and local runs share one Upstash database.
   */
  by?: "client" | "everyone";
}

/**
 * A sliding-window limit, per client IP or for everyone. The returned check gives a 429 response when the limit is
 * reached, or null when the request may go on.
 */
export function createRateLimit({
  name,
  requests,
  window,
  timeout,
  onTimeout = "allow",
  message,
  by = "client",
}: RateLimitPolicy) {
  let limiter: Ratelimit | undefined;

  return async function rateLimit(request: Request): Promise<Response | null> {
    limiter ??= new Ratelimit({
      redis: upstashRedis(),
      limiter: Ratelimit.slidingWindow(
        typeof requests === "function" ? requests() : requests,
        window,
      ),
      prefix: `ratelimit:${name}`,
      timeout,
    });
    const { success, reset, pending, reason } = await limiter.limit(identifier(request, by));
    waitUntil(pending);
    // On a timeout the library answers success: true; a route that costs money refuses instead.
    if (reason === "timeout" && onTimeout === "deny") return rateLimitUnavailable();
    return success ? null : tooManyRequests(retryAfterSeconds(reset, Date.now()), message);
  };
}

/** The key a request counts under, after the policy's prefix. */
function identifier(request: Request, by: "client" | "everyone"): string {
  if (by === "everyone") return process.env.VERCEL_ENV ?? "development";
  // Set by Vercel's edge, which overwrites what the client sends; absent locally.
  return ipAddress(request) ?? "unknown";
}
