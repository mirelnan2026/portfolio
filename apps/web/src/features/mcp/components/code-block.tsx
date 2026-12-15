"use client";

import { CheckIcon, CopyIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCopyText } from "@/lib/use-copy-text";

/**
 * A block of code or configuration with a small copy button in its top corner. Wrapped, never scrolled sideways (a
 * scrolling block would need keyboard focus); the right padding keeps the text clear of the button, and on touch screens, where the button is 44px, a one-line
 * block is tall enough to hold it (it ran past the address's block on a phone, 2026-12-15). The button is
 * named after what it copies (`label`), so two on one page are told apart, and shows that name as a tooltip. Every copy
 * on the page, the address included, is this one control (WCAG 3.2.4: one function, one look). "Copied." is announced and shown by the
 * check mark; a refusal is a visible line under the block, since a changed icon alone would not say what to do.
 */
export function CodeBlock({ children, label }: { children: string; label: string }) {
  const [state, copy] = useCopyText();

  return (
    <div className="flex flex-col gap-1.5">
      <div className="relative">
        <pre className="rounded-lg border p-3 pr-12 font-mono pointer-coarse:min-h-15 pointer-coarse:pr-16 text-sm whitespace-pre-wrap wrap-anywhere">
          <code>{children}</code>
        </pre>
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          aria-label={label}
          title={label}
          className="absolute top-2 right-2 bg-background pointer-coarse:size-11"
          onClick={() => {
            void copy(children);
          }}
        >
          {state === "copied" ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
        </Button>
      </div>
      <p
        aria-live="polite"
        className={state === "failed" ? "text-sm text-muted-foreground" : "sr-only"}
      >
        {state === "copied"
          ? "Copied."
          : state === "failed"
            ? "The browser refused the clipboard: select the text and copy it."
            : ""}
      </p>
    </div>
  );
}
