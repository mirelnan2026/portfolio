import { ArrowRightIcon } from "lucide-react";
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
 *
 * Each chip ends with →, hidden from assistive technology (the label is the link's name), and is underlined on hover
 * and focus: on the preview pass the bare chips read as tags, not links. Not ↗, which on this site means "opens in a
 * new tab": a chip stays in the tab and moves to a place on the page.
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
            className="inline-flex min-h-7 max-w-full items-center gap-1 rounded-full border border-input px-2.5 py-0.5 font-mono text-xs break-words no-underline underline-offset-2 hover:bg-accent hover:underline focus-visible:underline pointer-coarse:min-h-11"
          >
            <span className="min-w-0">{link.label}</span>
            <ArrowRightIcon aria-hidden="true" className="size-3 shrink-0" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
