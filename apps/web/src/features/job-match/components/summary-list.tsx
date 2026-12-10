import { interviewNote, type Summary, summaryLabels } from "../summary";

/**
 * The summary as a short list (ADR 0018, amended 2026-12-10): one line per match in the table's words, its count
 * after the label, then its first names separated by " · " and "and N more". A `<dl>`: each label names its line.
 */
export function SummaryList({ summary }: { summary: Summary }) {
  if (summary.kind === "sentence") return <p className="text-prose">{summary.text}</p>;
  return (
    <dl className="flex max-w-3xl flex-col gap-3">
      {summary.lines.map(({ kind, count, names, more }) => (
        <div key={kind}>
          <dt className="text-sm font-semibold">
            {summaryLabels[kind]} · <span className="text-brand">{count}</span>
            {kind === "interview" && (
              <span className="font-normal text-muted-foreground"> ({interviewNote})</span>
            )}
          </dt>
          <dd className="text-prose [overflow-wrap:anywhere]">
            {names.join(" · ")}
            {more > 0 && ` · and ${String(more)} more`}
          </dd>
        </div>
      ))}
    </dl>
  );
}
