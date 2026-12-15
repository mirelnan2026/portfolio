"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

type CopyState = "idle" | "copied" | "failed";

const copyLines = {
  idle: "",
  copied: "Copied.",
  failed: "The browser refused the clipboard: select the address and copy it.",
} as const satisfies Record<CopyState, string>;

/** The server's address, as text anyone can select, and a button that copies it. Nothing is sent anywhere. */
export function CopyEndpoint({ endpoint }: { endpoint: string }) {
  const [state, setState] = useState<CopyState>("idle");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(endpoint);
      setState("copied");
    } catch {
      setState("failed");
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <code className="rounded-lg border px-3 py-2 font-mono text-sm wrap-anywhere">
          {endpoint}
        </code>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            void copy();
          }}
        >
          Copy the address
        </Button>
      </div>
      {/* A live paragraph: the result of the copy is read once, where the button is. */}
      <p aria-live="polite" className="min-h-5 text-sm text-muted-foreground">
        {copyLines[state]}
      </p>
    </div>
  );
}
