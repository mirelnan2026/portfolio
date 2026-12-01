import { describe, expect, it } from "vitest";
import { rateLimitUnavailable, retryAfterSeconds, tooManyRequests } from "./rate-limit";

const now = 1_000_000;

describe("retryAfterSeconds", () => {
  it.each([
    ["a whole number of seconds", now + 3000, 3],
    ["a fraction, rounded up", now + 2001, 3],
    ["less than a second, at least 1", now + 1, 1],
    ["a reset already passed, at least 1", now - 500, 1],
  ])("returns %s", (_case, resetAt, expected) => {
    expect(retryAfterSeconds(resetAt, now)).toBe(expected);
  });
});

describe("tooManyRequests", () => {
  it("is a 429 that says when to retry and is never cached", () => {
    const response = tooManyRequests(7);
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("7");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns a generic JSON error", async () => {
    await expect(tooManyRequests(7).json()).resolves.toEqual({
      error: "Too many requests. Try again later.",
    });
  });

  it("returns the limit's own line when it has one, and keeps the time in the header", async () => {
    const response = tooManyRequests(
      42,
      "You've reached today's limit of questions. Try again tomorrow.",
    );
    expect(response.headers.get("Retry-After")).toBe("42");
    await expect(response.json()).resolves.toEqual({
      error: "You've reached today's limit of questions. Try again tomorrow.",
    });
  });
});

describe("rateLimitUnavailable", () => {
  it("is a 503 that is never cached", () => {
    const response = rateLimitUnavailable();
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns a generic JSON error that does not name the limiter", async () => {
    await expect(rateLimitUnavailable().json()).resolves.toEqual({
      error: "The service is unavailable right now. Try again later.",
    });
  });
});
