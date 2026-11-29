import Link from "next/link";
import type { MouseEvent } from "react";
import type { SourceLink } from "../client";

interface SourceChipsProps {
  sources: readonly SourceLink[];
  /** Called when a chip is followed in this tab, so the panel can close and hand focus to the place it leads to. */
  onFollow: (link: SourceLink) => void;
}

/** A click that opens the link elsewhere (new tab or window, download): the panel stays as it is. */
const opensElsewhere = (event: MouseEvent<HTMLAnchorElement>) =>
  event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

/**
 * The places an answer came from (ADR 0016), as links in the same tab under the answer: a list named "Sources", one
 * chip per record, labelled and linked by the server. Nothing is rendered for an answer without sources.
 */
export function SourceChips({ sources, onFollow }: SourceChipsProps) {
  if (sources.length === 0) {
    return null;
  }
  return (
    <ul aria-label="Sources" className="flex flex-wrap gap-1.5">
      {sources.map((link) => (
        <li key={link.href} className="max-w-full">
          {/* Link, not <a>: a plain anchor to "/?skill=…" would reload the page and lose the conversation. */}
          <Link
            href={link.href}
            onClick={(event) => {
              if (!opensElsewhere(event)) {
                onFollow(link);
              }
            }}
            className="inline-flex min-h-7 max-w-full items-center rounded-full border border-input px-2.5 py-0.5 font-mono text-xs break-words no-underline hover:bg-accent pointer-coarse:min-h-11"
          >
            {link.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
