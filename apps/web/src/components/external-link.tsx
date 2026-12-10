import { cn } from "cn";
import type { ReactNode } from "react";

/**
 * A link to another site (the owner's profiles, the products in the timeline), in a new tab as WCAG G201 asks: a
 * visible ↗ (decoration, `aria-hidden`) and "(opens in a new tab)" for assistive technology, so the name reads
 * "LinkedIn (opens in a new tab)". `noopener noreferrer`: the new page gets no handle on this one and no referrer.
 * Two variants, no `className`: `plain` takes the look of its line (the footer), `emphasis` stands out of a muted or
 * mono line in the text colour, 14px medium sans (the hero's contact line, the timeline's products).
 */
export function ExternalLink({
  href,
  variant = "plain",
  children,
}: {
  href: string;
  variant?: "plain" | "emphasis";
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "underline underline-offset-4",
        variant === "emphasis" && "font-sans text-sm font-medium text-foreground",
      )}
    >
      {/* A no-break space ties ↗ to the link's last word: on a phone it fell onto a line of its own (2026-12-10). It
          sits in the hidden span, so the name keeps one plain space: "LinkedIn (opens in a new tab)". */}
      {children}
      <span aria-hidden="true">{"\u00a0"}↗</span>{" "}
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}
