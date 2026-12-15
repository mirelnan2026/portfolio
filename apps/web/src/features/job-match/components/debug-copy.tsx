"use client";

import { Button } from "@/components/ui/button";
import { type CopyState, useCopyText } from "@/lib/use-copy-text";
import { debugDataOf } from "../debug-data";
import type { ShownResult } from "../reducer";

const copyLines = {
  idle: "",
  copied: "Copied to the clipboard as JSON.",
  failed: "The browser refused the clipboard: nothing was copied.",
} as const satisfies Record<CopyState, string>;

/**
 * A debug tool, never on production (ADR 0021): copies the result as the page holds it, the description, each row
 * with its evidence and importance, the coverage and the summary, as JSON, to judge it outside the page. Rendered only
 * behind `process.env.DEBUG_TOOLS === "true"`, written inline where it is imported. Nothing is sent anywhere.
 */
export function DebugCopy({ result }: { result: ShownResult }) {
  const [state, copyText] = useCopyText();

  // The data is read when the button is pressed, so it carries the importances as they are then.
  const copy = () => {
    const data = debugDataOf(result, process.env.DEBUG_BUILD ?? "", new Date());
    return copyText(`${JSON.stringify(data, null, 2)}\n`);
  };

  return (
    <aside
      aria-label="Debug"
      className="flex max-w-3xl flex-wrap items-center gap-3 rounded-xl border border-dashed border-input px-3.5 py-3"
    >
      <span className="font-mono text-xs text-muted-foreground uppercase">
        Debug · not on production
      </span>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          void copy();
        }}
      >
        Copy debug data
      </Button>
      {/* A live paragraph, not role="status": the page's own status line is the analysis's. */}
      <p aria-live="polite" className="text-sm text-muted-foreground">
        {copyLines[state]}
      </p>
    </aside>
  );
}
