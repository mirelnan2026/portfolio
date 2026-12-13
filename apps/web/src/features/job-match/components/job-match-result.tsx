"use client";

import { useEffect, useRef } from "react";
import { SectionHeading } from "@/components/section-heading";
import { jobMatchLimits } from "@mirelnan/ai";
import type { PageImportance } from "../coverage";
import type { ShownResult } from "../reducer";
import { summaryOf } from "../summary";
import { CoverageMeter } from "./coverage-meter";
import { DebugCopy } from "./debug-copy";
import { Requirements } from "./requirements";
import { SummaryList } from "./summary-list";

/**
 * A matched result (ADR 0018): the coverage, the summary as a short list, the table, then the caution. A description
 * with no checkable requirement has no coverage and no table, only the summary. When a result arrives, focus moves to its first heading, so a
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
  const summary = summaryOf({
    rows: result.rows,
    importances: result.importances,
    forInterview: result.forInterview,
  });

  // `groups` is new with every result and kept when an importance changes: it marks a result's arrival. Effects run
  // again when the page comes back from a link followed to the evidence (Next keeps it hidden in an Activity), so
  // the ref remembers the result already focused and Back leaves focus where the browser puts it.
  useEffect(() => {
    if (focusedFor.current === result.groups) return;
    focusedFor.current = result.groups;
    if (mayTakeFocus()) headingRef.current?.focus();
  }, [result.groups, mayTakeFocus]);

  // Inline, never a helper: the build sees a constant and drops the debug code on production (ADR 0021). Right under
  // the result's heading, so it is on screen when the page moves to the result (owner request, 2026-12-13).
  const debug = process.env.DEBUG_TOOLS === "true" ? <DebugCopy result={result} /> : null;

  return (
    <div className="flex flex-col gap-10 border-t pt-10">
      {hasRows ? (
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
          {debug}
          <CoverageMeter rows={result.rows} importances={result.importances} />
          {/* The summary right under the bar, before the table: on a long description the table runs for
              screens, and the summary is what a reader wants first (owner decision, 2026-12-10). With nothing
              counted, the bar's own line asks for an importance, so the summary adds nothing. */}
          {summary.kind === "lines" && <SummaryList summary={summary} />}
          <Requirements
            groups={result.groups}
            importances={result.importances}
            onImportance={onImportance}
          />
          <Caution />
        </section>
      ) : (
        <section aria-labelledby="job-match-summary" className="flex max-w-3xl flex-col gap-3">
          <div tabIndex={-1} ref={headingRef} className="w-fit outline-offset-4">
            <SectionHeading id="job-match-summary">Summary</SectionHeading>
          </div>
          {earlierLine !== null && <EarlierResult line={earlierLine} />}
          {debug}
          <SummaryList summary={summary} />
          <Caution />
        </section>
      )}
    </div>
  );
}

/** The caution that closes the result. */
function Caution() {
  return (
    <p className="max-w-3xl text-sm text-muted-foreground">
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
