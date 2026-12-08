import type { MatchLevel } from "@mirelnan/ai";
import { cn } from "cn";
import { matchLabels } from "../groups";

/** How many of the three dots are filled for each match: never told by colour alone. */
const filledDots = { strong: 3, partial: 2, missing: 0 } as const satisfies Record<
  MatchLevel,
  number
>;

const pillTone = {
  strong: "border-brand font-semibold text-brand",
  partial: "border-input font-medium text-foreground",
  missing: "border-dashed border-input font-medium text-muted-foreground",
} as const satisfies Record<MatchLevel, string>;

/**
 * A requirement's match (ADR 0018): an outlined pill with no fill, the word and three dots (●●● Strong, ●●○ Partial,
 * ○○○ Missing). The word carries the meaning; the dots are SVG circles in `currentColor`, hidden from assistive
 * technology, never the ● ○ characters and never a ✓ (it means "Owned" here). Strong's outline is the accent,
 * Partial's the input border, Missing's dashed.
 */
export function MatchPill({ match }: { match: MatchLevel }) {
  return (
    <span
      data-match={match}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-sm whitespace-nowrap",
        pillTone[match],
      )}
    >
      <svg width="26" height="8" viewBox="0 0 26 8" aria-hidden="true" className="shrink-0">
        {[4, 13, 22].map((cx, dot) =>
          dot < filledDots[match] ? (
            <circle key={cx} cx={cx} cy="4" r="3.25" fill="currentColor" />
          ) : (
            <circle key={cx} cx={cx} cy="4" r="2.75" fill="none" stroke="currentColor" />
          ),
        )}
      </svg>
      {matchLabels[match]}
    </span>
  );
}
