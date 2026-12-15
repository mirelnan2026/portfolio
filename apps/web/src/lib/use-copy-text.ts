"use client";

import { useEffect, useRef, useState } from "react";

export type CopyState = "idle" | "copied" | "failed";

/** How long "copied" shows before the control returns to its resting state. */
export const copiedResetMs = 2000;

/**
 * Shared by every copy control of the app (the MCP page's code blocks, the address included, job match's debug data), so they
 * behave alike. Copies text to the clipboard and says how it went: `copied`, back to `idle` after `copiedResetMs`, or `failed`
 * when the browser refuses (no permission, an insecure page), which stays until the next attempt. The timer is
 * cleared on unmount and by a new copy, so a late reset never hides a newer result.
 */
export function useCopyText(): [CopyState, (text: string) => Promise<void>] {
  const [state, setState] = useState<CopyState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );

  const copy = async (text: string) => {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
      timer.current = setTimeout(() => {
        setState("idle");
      }, copiedResetMs);
    } catch {
      setState("failed");
    }
  };

  return [state, copy];
}
