"use client";

import { useSyncExternalStore } from "react";

/** Which error page a test asks for: `page` (error.tsx) or `global` (global-error.tsx). */
export type ErrorBoundaryName = "page" | "global";

/** True when the address asks this boundary to fail: `?e2e-error=page` or `?e2e-error=global`. */
export function asksToFail(search: string, boundary: ErrorBoundaryName): boolean {
  return new URLSearchParams(search).get("e2e-error") === boundary;
}

/** The address is read on each render: nothing to subscribe to. */
const subscribeToNothing = () => () => undefined;

/**
 * Test hook for the error pages, rendered only in builds with `E2E_ERROR_PAGES=true` (CI). Pages are prerendered, so
 * the only errors a visitor can meet are thrown in the browser: this one throws while rendering, after hydration,
 * when the address asks for it, and stops once the address no longer does, so "Try again" can be tested.
 */
export function E2eErrorTrigger({ boundary }: { boundary: ErrorBoundaryName }) {
  // `false` on the server and during hydration (the prerendered HTML has no address), then the address decides.
  const fails = useSyncExternalStore(
    subscribeToNothing,
    () => asksToFail(window.location.search, boundary),
    () => false,
  );
  if (fails) {
    throw new Error(`E2E: the ${boundary} error page was asked for`);
  }
  return null;
}
