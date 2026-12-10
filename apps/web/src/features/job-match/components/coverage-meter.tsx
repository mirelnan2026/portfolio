import { cn } from "cn";
import { Disclosure } from "@/components/disclosure";
import type { ResultRow } from "../contract";
import {
  bandSentences,
  coverageBand,
  coveragePoints,
  formatPoints,
  type PageImportance,
  rowPoints,
} from "../coverage";

/*
 * In forced colours the browser replaces every background, which left the bar empty under a sentence saying "Most"
 * (found 2026-12-08). The fill keeps its shape there instead, in the system's text colour.
 */
const earnedFill = "bg-brand forced-colors:bg-[CanvasText] forced-colors:forced-color-adjust-none";

/**
 * The weighted coverage (ADR 0018): a sentence naming its band, never a number, announced when an importance changes;
 * a bar for the eye, filled as far as the points earned (owner decision, 2026-12-10: one fill, no legend; which
 * requirement is Strong or Partial is the table's job), hidden from assistive technology since the sentence says it;
 * and how it is calculated, closed, with each requirement's points.
 */
export function CoverageMeter({
  rows,
  importances,
}: {
  rows: readonly ResultRow[];
  importances: readonly PageImportance[];
}) {
  const points = coveragePoints(rows, importances);
  const band = coverageBand(points);
  const earned = points.strong + points.partial;

  return (
    <div className="flex flex-col gap-3">
      <p aria-live="polite" className="text-prose">
        {band === null ? (
          "Give at least one requirement an importance."
        ) : (
          <>
            {/* The band's word in the accent: it is the result's one piece of information (owner decision, 2026-12-10). */}
            <strong className="font-bold tracking-wide text-brand uppercase">
              {bandSentences[band].word}
            </strong>{" "}
            {bandSentences[band].rest}
          </>
        )}
      </p>

      {band !== null && (
        <>
          <div
            aria-hidden="true"
            data-testid="coverage-bar"
            className="flex h-3.5 gap-0.5 rounded-full border border-input bg-background p-0.5"
          >
            {/* Nothing earned draws nothing; a fill that reaches the end of the track (Everything) is rounded there too. */}
            {earned > 0 && (
              <span
                data-segment="earned"
                className={cn(
                  "min-w-1 rounded-l-full motion-safe:transition-[width]",
                  earnedFill,
                  earned === points.total && "rounded-r-full",
                )}
                style={{ width: `${String((100 * earned) / points.total)}%` }}
              />
            )}
          </div>
        </>
      )}

      <Disclosure closedLabel="How it is calculated" openLabel="How it is calculated">
        <div className="flex flex-col gap-3 pt-2 text-sm text-prose">
          <p>
            Importance sets the points each requirement puts at stake: High 4, Medium 2, Low 1, each
            level twice the one below; Not counted puts none. Strong earns all of them, Partial
            half, Missing none.
          </p>
          <p>
            Everything: all of the points. Most: three quarters or more. Some: a quarter to three
            quarters. Little or none: under a quarter.
          </p>
          <table className="w-full text-left">
            <caption className="sr-only">Points per requirement</caption>
            <thead className="font-mono text-xs text-muted-foreground">
              <tr className="border-b">
                <th scope="col" className="py-1.5 pr-3 font-medium">
                  Requirement
                </th>
                <th scope="col" className="py-1.5 pr-3 text-right font-medium whitespace-nowrap">
                  At stake
                </th>
                <th scope="col" className="py-1.5 text-right font-medium">
                  Earned
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                const { atStake, earned } = rowPoints(
                  row.match,
                  importances[index] ?? "not-counted",
                );
                return (
                  <tr key={index} className="border-b">
                    <th scope="row" className="py-1.5 pr-3 font-normal [overflow-wrap:anywhere]">
                      {row.text}
                    </th>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{formatPoints(atStake)}</td>
                    <td className="py-1.5 text-right tabular-nums">{formatPoints(earned)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="font-semibold text-foreground">
              <tr>
                <th scope="row" className="py-1.5 pr-3">
                  Total
                </th>
                <td className="py-1.5 pr-3 text-right tabular-nums">
                  {formatPoints(points.total)}
                </td>
                <td className="py-1.5 text-right tabular-nums">
                  {formatPoints(points.strong + points.partial)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Disclosure>
    </div>
  );
}
