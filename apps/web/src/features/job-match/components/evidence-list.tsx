import Link from "next/link";
import type { ReactNode } from "react";
import { Disclosure } from "@/components/disclosure";
import { OwnedBadge } from "@/components/owned-badge";
import { askedDuration, askedToShow } from "../asked-duration";
import type { ResultRow, ShownEvidence } from "../contract";
import { similarToText } from "../similar-to";

const linkClass = "font-medium text-foreground underline underline-offset-3";

/** A place on the home page, in the same tab: the page is kept while hidden, so Back finds the result again. */
function Place({ href, children }: { href: string | null; children: ReactNode }) {
  return href === null ? (
    children
  ) : (
    <Link href={href} className={linkClass}>
      {children}
    </Link>
  );
}

/** A highlight is a sentence: it reads as text, and the role, phase and years under it are the link. */
function isHighlight(evidence: ShownEvidence): boolean {
  return evidence.id.startsWith("highlight:") || evidence.id.startsWith("project-highlight:");
}

/** Only a skill and the career say how long: they carry the years asked after theirs ("4 years, 5 years asked"). */
function showsDuration(evidence: ShownEvidence): boolean {
  return evidence.id.startsWith("skill:") || evidence.id === "career";
}

function EvidenceItem({
  evidence,
  asked,
  similar,
}: {
  evidence: ShownEvidence;
  asked: number | null;
  similar: string | null;
}) {
  if (isHighlight(evidence)) {
    return (
      <li>
        {evidence.label}
        {evidence.ownership === "owned" && (
          <>
            {" "}
            <OwnedBadge />
          </>
        )}
        {evidence.context !== null && (
          <span className="block">
            <Place href={evidence.href}>{evidence.context}</Place>
          </span>
        )}
      </li>
    );
  }
  const askedPart =
    asked !== null && showsDuration(evidence) ? `, ${askedDuration(asked)} asked` : "";
  return (
    <li>
      <Place href={evidence.href}>{evidence.label}</Place>
      {evidence.context !== null && ` · ${evidence.context}${askedPart}`}
      {similar !== null && evidence.id.startsWith("skill:") && ` · ${similar}`}
    </li>
  );
}

const listClass = "flex flex-col gap-2 text-sm text-prose [overflow-wrap:anywhere]";

/**
 * The evidence a match cites (ADR 0018), every word from the data: a highlight as its sentence, "Owned" when it was
 * owned and its place as the link; any other record by its name, linked, then what it adds ("TypeScript · 4 years,
 * 5 years asked", the years built by code from the years check), and on a row the related skills made Partial what
 * its skills are similar to ("React.js · 4 years · similar to Vue.js"). A requirement with none is not in the CV. With
 * The years asked follow a skill's only on a row short of Strong (`askedToShow`). With
 * `shown` (3 in the table, 2 on the phone cards), only that many come first and the rest sit behind "Show all N pieces of evidence";
 * one hidden piece is shown instead, since a toggle for one line costs as much room as the line.
 */
export function EvidenceList({ row, shown }: { row: ResultRow; shown?: number }) {
  if (row.evidence.length === 0) {
    return <p className="text-sm text-muted-foreground">Not in the CV.</p>;
  }
  const asked = askedToShow(row);
  const similar = similarToText(row.similarTo);
  const items = row.evidence.map((evidence) => (
    <EvidenceItem key={evidence.id} evidence={evidence} asked={asked} similar={similar} />
  ));
  if (shown === undefined || items.length <= shown + 1) {
    return <ul className={listClass}>{items}</ul>;
  }
  return (
    <div className="flex flex-col gap-1">
      <ul className={listClass}>{items.slice(0, shown)}</ul>
      <Disclosure
        tone="muted"
        closedLabel={`Show all ${String(items.length)} pieces of evidence`}
        openLabel="Show fewer"
      >
        <ul className={`${listClass} pt-1`}>{items.slice(shown)}</ul>
      </Disclosure>
    </div>
  );
}
