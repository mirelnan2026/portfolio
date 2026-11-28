import * as Sentry from "@sentry/nextjs";
import { waitUntil } from "@vercel/functions";
import { readErrorReportingEnv } from "./env";
import { scrubErrorEvent } from "./scrub-error-event";

/**
 * Starts Sentry for this server instance (ADR 0014), or does nothing without SENTRY_DSN. Not `server-only`: it is
 * loaded by instrumentation.ts, outside the React Server graph, and the DSN is not a secret.
 */
export function initErrorReporting(env: Record<string, string | undefined>): boolean {
  const { SENTRY_DSN } = readErrorReportingEnv(env);
  if (SENTRY_DSN === undefined) {
    return false;
  }
  Sentry.init({
    dsn: SENTRY_DSN,
    environment: env.VERCEL_ENV ?? "development",
    // Every category is on by default in the v11 SDK. Local variables would hold the question of a failed chat turn.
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
    beforeSend: scrubErrorEvent,
  });
  return true;
}

/** Sends a handled error, and keeps the function alive until it is sent: Vercel may freeze it after the response. */
export function reportError(error: unknown, tags: Record<string, string>): void {
  Sentry.captureException(error, { tags });
  waitUntil(Sentry.flush(2_000));
}
