import { captureRequestError } from "@sentry/nextjs";

/** Runs once per server instance: starts error reporting on the Node.js runtime (ADR 0014). */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { initErrorReporting } = await import("./server/error-reporting");
    initErrorReporting(process.env);
  }
}

// Errors that escape a route or a render. Until register() has started Sentry, it sends nothing.
export const onRequestError = captureRequestError;
