"use client";

import { useEffect, useRef } from "react";
import { SectionHeading } from "@/components/section-heading";
import { jobMatchLimits } from "@mirelnan/ai";
import type { PageImportance } from "../coverage";
import type { ShownResult } from "../reducer";
import { summarySentences } from "../summary";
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
  busy,
  mayTakeFocus,
  onImportance,
}: {
  result: ShownResult;
  busy: boolean;
  /** Asked once per result, when it arrives. */
  mayTakeFocus: () => boolean;
  onImportance: (index: number, importance: PageImportance) => void;
}) {
  const headingRef = useRef<HTMLDivElement>(null);
  const focusedFor = useRef<ShownResult["groups"] | null>(null);
  const hasRows = result.rows.length > 0;

  // `groups` is new with every result and kept when an importance changes: it marks a result's arrival. Effects run
  // again when the page comes back from a link followed to the evidence (Next keeps it hidden in an Activity), so
  // the ref remembers the result already focused and Back leaves focus where the browser puts it.
  useEffect(() => {
    if (focusedFor.current === result.groups) return;
    focusedFor.current = result.groups;
    if (mayTakeFocus()) headingRef.current?.focus();
  }, [result.groups, mayTakeFocus]);

  return (
    <div aria-busy={busy} className="flex flex-col gap-10 border-t pt-10">
      {hasRows && (
        <section aria-labelledby="job-match-results" className="flex flex-col gap-6">
          <div tabIndex={-1} ref={headingRef} className="w-fit outline-offset-4">
            <SectionHeading id="job-match-results">Requirements and evidence</SectionHeading>
          </div>
          {result.atLimit && (
            <p className="text-sm text-muted-foreground">
              Only the first {jobMatchLimits.maxRequirements} requirements were analysed: the
              description has more than one analysis reads.
            </p>
          )}
          <CoverageMeter rows={result.rows} importances={result.importances} />
          <Requirements
            groups={result.groups}
            importances={result.importances}
            onImportance={onImportance}
          />
        </section>
      )}

      <section aria-labelledby="job-match-summary" className="flex max-w-3xl flex-col gap-3">
        <div
          tabIndex={-1}
          ref={hasRows ? undefined : headingRef}
          className="w-fit outline-offset-4"
        >
          <SectionHeading id="job-match-summary">Summary</SectionHeading>
        </div>
        <p className="text-prose">
          {summarySentences({
            rows: result.rows,
            importances: result.importances,
            forInterview: result.forInterview,
          }).join(" ")}
        </p>
        <p className="text-sm text-muted-foreground">
          AI answers can be wrong: check the linked evidence on the page. The bar and the summary
          follow the importance you set; nothing you paste is stored.
        </p>
      </section>
    </div>
  );
}
