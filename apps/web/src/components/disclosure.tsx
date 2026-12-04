import { cn } from "cn";
import type { ReactNode, Ref } from "react";

/**
 * A native show/hide toggle (`<details>`, no JavaScript): the summary reads `closedLabel` while closed and
 * `openLabel` while open. The target is 24px through padding and 44px under a coarse pointer (a `display: flex`
 * summary would lose its disclosure marker). Two tones: `default` in the text colour, `muted` beside muted meta lines.
 * The labels follow only their own `<details>` (`[open]>summary>`), not `group-open`, which matches any open
 * ancestor: a closed disclosure inside an open one would read "Show fewer". The content's spacing is the caller's.
 */
export function Disclosure({
  closedLabel,
  openLabel,
  tone = "default",
  ref,
  children,
}: {
  closedLabel: ReactNode;
  openLabel: ReactNode;
  tone?: "default" | "muted";
  ref?: Ref<HTMLDetailsElement>;
  children: ReactNode;
}) {
  return (
    <details ref={ref} data-slot="disclosure">
      <summary
        className={cn(
          "w-fit cursor-pointer py-0.5 text-sm font-medium pointer-coarse:py-3",
          tone === "muted" && "text-muted-foreground hover:text-foreground",
        )}
      >
        <span className="[[open]>summary>&]:hidden">{closedLabel}</span>
        <span className="hidden [[open]>summary>&]:inline">{openLabel}</span>
      </summary>
      {children}
    </details>
  );
}
