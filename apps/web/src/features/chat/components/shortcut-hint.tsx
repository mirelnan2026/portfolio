"use client";

import { useSyncExternalStore } from "react";
import { shortcutLabel } from "../chat-shortcut";

/** The platform never changes while the page is open: nothing to subscribe to. */
const subscribe = () => () => undefined;

function platformOf(): string {
  const { userAgentData } = navigator as Navigator & { userAgentData?: { platform: string } };
  return userAgentData?.platform ?? navigator.platform;
}

/**
 * The chat's shortcut, shown on the header's button from `sm` up. The server cannot know the visitor's keyboard, so
 * it renders nothing and the browser fills it in after hydration (no mismatch). Hidden from assistive technology:
 * the button announces it through `aria-keyshortcuts`, and its name stays "Ask about me".
 */
export function ShortcutHint() {
  const label = useSyncExternalStore(
    subscribe,
    () => shortcutLabel(platformOf()),
    () => null,
  );
  if (label === null) {
    return null;
  }
  return (
    <kbd
      aria-hidden="true"
      className="hidden rounded border border-input px-1 font-mono text-xs text-muted-foreground sm:inline"
    >
      {label}
    </kbd>
  );
}
