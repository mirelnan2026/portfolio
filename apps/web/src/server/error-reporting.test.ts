import * as Sentry from "@sentry/nextjs";
import { waitUntil } from "@vercel/functions";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { initErrorReporting, reportError } from "./error-reporting";
import { scrubErrorEvent } from "./scrub-error-event";

vi.mock("@sentry/nextjs", () => ({
  init: vi.fn(),
  captureException: vi.fn(),
  flush: vi.fn(() => Promise.resolve(true)),
}));
vi.mock("@vercel/functions", () => ({ waitUntil: vi.fn() }));

// Fictitious DSN with made-up ids.
const dsn = "https://0123456789abcdef0123456789abcdef@o1234567.ingest.de.sentry.io/7654321";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("initErrorReporting", () => {
  it("does not start Sentry without a DSN, so CI, builds and local runs send nothing", () => {
    expect(initErrorReporting({})).toBe(false);
    expect(Sentry.init).not.toHaveBeenCalled();
  });

  it("starts Sentry with the DSN and the deployment's environment", () => {
    expect(initErrorReporting({ SENTRY_DSN: dsn, VERCEL_ENV: "preview" })).toBe(true);
    expect(Sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({ dsn, environment: "preview" }),
    );
  });

  it("names a run outside Vercel 'development'", () => {
    initErrorReporting({ SENTRY_DSN: dsn });
    expect(Sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({ environment: "development" }),
    );
  });

  it("collects no visitor data: no user, cookies, headers, bodies, query, AI inputs or outputs, or local variables", () => {
    initErrorReporting({ SENTRY_DSN: dsn });
    // Each of these is on by default in the v11 SDK. Local variables would hold the question in a failed chat turn.
    expect(Sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({
        dataCollection: {
          userInfo: false,
          cookies: false,
          httpHeaders: false,
          httpBodies: [],
          urlQueryParams: false,
          genAI: { inputs: false, outputs: false },
          mcp: { inputs: false, outputs: false },
          databaseQueryData: false,
          stackFrameVariables: false,
        },
      }),
    );
  });

  it("scrubs every event before it is sent", () => {
    initErrorReporting({ SENTRY_DSN: dsn });
    expect(Sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({ beforeSend: scrubErrorEvent }),
    );
  });

  it("sends errors only: no tracing", () => {
    initErrorReporting({ SENTRY_DSN: dsn });
    const options = vi.mocked(Sentry.init).mock.calls[0]?.[0];
    expect(options).not.toHaveProperty("tracesSampleRate");
    expect(options).not.toHaveProperty("tracesSampler");
  });
});

describe("reportError", () => {
  it("sends the error with its tags", () => {
    const error = new Error("Request timed out.");
    reportError(error, { feature: "chat" });
    expect(Sentry.captureException).toHaveBeenCalledWith(error, { tags: { feature: "chat" } });
  });

  it("keeps the function alive until the event is sent, since Vercel may freeze it after the response", () => {
    reportError(new Error("Request timed out."), { feature: "chat" });
    expect(Sentry.flush).toHaveBeenCalled();
    expect(waitUntil).toHaveBeenCalledWith(expect.any(Promise));
  });
});
