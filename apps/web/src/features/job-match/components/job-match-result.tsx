"use client";

import { cn } from "cn";
import { useEffect, useRef } from "react";
import { SectionHeading } from "@/components/section-heading";
import { jobMatchLimits } from "@mirelnan/ai";
import type { PageImportance } from "../coverage";
import type { ShownResult } from "../reducer";
import { summarySentences } from "../summary";
import { ClampedSummary } from "./clamped-summary";
import { CoverageMeter } from "./coverage-meter";
import { Requirements } from "./requirements";

/**
 * A matched result (ADR 0018): the coverage, then the summary and its caution. A description with no checkable
 * requirement has no coverage, only the summary. When a result arrives, focus moves to its first heading, so a
 * keyboard or screen-reader user lands on what changed, unless `mayTakeFocus` says the visitor is busy elsewhere (the
 * field); a changed importance does not move it.
 */
export function JobMatchResult({
  result,
  earlierLine,
  mayTakeFocus,
  onImportance,
}: {
  result: ShownResult;
  /** Said under the first heading when the result answered an earlier description than the one in the field. */
  earlierLine: string | null;
  /** Asked once per result, when it arrives. */
  mayTakeFocus: () => boolean;
  onImportance: (index: number, importance: PageImportance) => void;
}) {
  const headingRef = useRef<HTMLDivElement>(null);
  const focusedFor = useRef<ShownResult["groups"] | null>(null);
  const hasRows = result.rows.length > 0;
  const summary = summarySentences({
    rows: result.rows,
    importances: result.importances,
    forInterview: result.forInterview,
  }).join(" ");

  // `groups` is new with every result and kept when an importance changes: it marks a result's arrival. Effects run
  // again when the page comes back from a link followed to the evidence (Next keeps it hidden in an Activity), so
  // the ref remembers the result already focused and Back leaves focus where the browser puts it.
  useEffect(() => {
    if (focusedFor.current === result.groups) return;
    focusedFor.current = result.groups;
    if (mayTakeFocus()) headingRef.current?.focus();
  }, [result.groups, mayTakeFocus]);

  return (
    <div className="flex flex-col gap-10 border-t pt-10">
      {hasRows && (
        <section aria-labelledby="job-match-results" className="flex flex-col gap-6">
          <div tabIndex={-1} ref={headingRef} className="w-fit outline-offset-4">
            <SectionHeading id="job-match-results">Requirements and evidence</SectionHeading>
          </div>
          {earlierLine !== null && <EarlierResult line={earlierLine} />}
          {result.atLimit && (
            <p className="text-sm text-muted-foreground">
              Only the first {jobMatchLimits.maxRequirements} requirements were analysed: the
              description has more.
            </p>
          )}
          <CoverageMeter rows={result.rows} importances={result.importances} />
          {/* On phones the summary comes before the cards (they run long), cut to four lines; from `md` it stays
              under the table. Only one of the two is displayed, so assistive technology meets one. */}
          <section
            aria-labelledby="job-match-summary-phone"
            className="flex flex-col gap-3 md:hidden"
          >
            <div>
              <SectionHeading id="job-match-summary-phone">Summary</SectionHeading>
            </div>
            <ClampedSummary text={summary} />
          </section>
          <Requirements
            groups={result.groups}
            importances={result.importances}
            onImportance={onImportance}
          />
          {/* On phones the caution closes the result, after the cards, rather than pushing the first card down. */}
          <Caution className="md:hidden" />
        </section>
      )}

      <section
        aria-labelledby="job-match-summary"
        className={`${hasRows ? "hidden md:flex" : "flex"} max-w-3xl flex-col gap-3`}
      >
        <div
          tabIndex={-1}
          ref={hasRows ? undefined : headingRef}
          className="w-fit outline-offset-4"
        >
          <SectionHeading id="job-match-summary">Summary</SectionHeading>
        </div>
        {!hasRows && earlierLine !== null && <EarlierResult line={earlierLine} />}
        <p className="text-prose">{summary}</p>
        <Caution />
      </section>
    </div>
  );
}

/** The caution under the summary, wherever the summary is. */
function Caution({ className }: { className?: string }) {
  return (
    <p className={cn("text-sm text-muted-foreground", className)}>
      AI answers can be wrong: check the linked evidence on the page. The bar and the summary follow
      the importance you set; nothing you paste is stored.
    </p>
  );
}

/** The line under a result that came back: which description it answered, so it is not read as the field's. */
function EarlierResult({ line }: { line: string }) {
  return (
    <p className="max-w-3xl rounded-xl border border-dashed border-input px-3.5 py-3 text-sm">
      {line}
    </p>
  );
}
