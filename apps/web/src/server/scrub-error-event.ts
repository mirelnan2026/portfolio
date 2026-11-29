import type { ErrorEvent } from "@sentry/nextjs";

/** The url without its query string, or nothing when it cannot be parsed: a query can carry what a visitor typed. */
function withoutQuery(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    return parsed.origin + parsed.pathname;
  } catch {
    return undefined;
  }
}

/**
 * Sentry's beforeSend (ADR 0014): keeps what the error is and where it happened, drops everything that could hold
 * the visitor's question or address. A pure function, so it is tested without Sentry.
 */
export function scrubErrorEvent(event: ErrorEvent): ErrorEvent {
  const scrubbed: ErrorEvent = { ...event };
  delete scrubbed.user;
  delete scrubbed.breadcrumbs;
  delete scrubbed.extra;
  if (event.request !== undefined) {
    const url = event.request.url === undefined ? undefined : withoutQuery(event.request.url);
    scrubbed.request = {
      ...(event.request.method === undefined ? {} : { method: event.request.method }),
      ...(url === undefined ? {} : { url }),
    };
  }
  return scrubbed;
}
