import Link from "next/link";
import type { ReactNode } from "react";
import { OwnedBadge } from "@/components/owned-badge";
import { askedDuration } from "../asked-duration";
import type { ResultRow, ShownEvidence } from "../contract";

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

function EvidenceItem({ evidence, asked }: { evidence: ShownEvidence; asked: number | null }) {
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
    </li>
  );
}

/**
 * The evidence a match cites (ADR 0018), every word from the data: a highlight as its sentence, "Owned" when it was
 * owned and its place as the link; any other record by its name, linked, then what it adds ("TypeScript · 4 years,
 * 5 years asked", the years built by code from the years check). A requirement with none is not in the CV.
 */
export function EvidenceList({ row }: { row: ResultRow }) {
  if (row.evidence.length === 0) {
    return <p className="text-sm text-muted-foreground">Not in the CV.</p>;
  }
  const asked = row.years?.asked ?? null;
  return (
    <ul className="flex flex-col gap-2 text-sm text-prose [overflow-wrap:anywhere]">
      {row.evidence.map((evidence) => (
        <EvidenceItem key={evidence.id} evidence={evidence} asked={asked} />
      ))}
    </ul>
  );
}
