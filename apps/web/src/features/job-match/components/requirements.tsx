import type { RequirementImportance } from "@mirelnan/ai";
import { useId } from "react";
import { Card } from "@/components/card";
import type { PageImportance } from "../coverage";
import { type MatchGroup, matchLabels } from "../groups";
import { EvidenceList } from "./evidence-list";
import { ImportanceSelect } from "./importance-select";
import { MatchPill } from "./match-pill";

/** The description's own label under each requirement: shown as written, never edited. */
const descriptionLabels = {
  required: "Required",
  "nice-to-have": "Nice to have",
} as const satisfies Record<RequirementImportance, string>;

const explanation =
  "Grouped by match, required before nice to have. Change the importance to match the role; the rows stay where they are.";

const groupHeading = "font-mono text-xs font-semibold tracking-wider text-foreground uppercase";

interface RequirementsProps {
  groups: readonly MatchGroup[];
  importances: readonly PageImportance[];
  onImportance: (index: number, importance: PageImportance) => void;
}

function Requirement({ text, label }: { text: string; label: RequirementImportance }) {
  return (
    <>
      <span className="block font-medium [overflow-wrap:anywhere]">{text}</span>
      <span className="font-mono text-xs text-muted-foreground">{descriptionLabels[label]}</span>
    </>
  );
}

/**
 * Each requirement with its importance, evidence and match (ADR 0018), grouped by match in the order fixed when the
 * result arrived. From `md` a table (a `<tbody>` per group, headed by a `rowgroup` cell with its count); below it one
 * card per requirement under an `h3` per group. Both hold the same data; the hidden one is `display: none`, so
 * assistive technology meets only one.
 */
export function Requirements({ groups, importances, onImportance }: RequirementsProps) {
  const ids = useId();

  const select = (text: string, index: number) => (
    <ImportanceSelect
      requirement={text}
      value={importances[index] ?? "not-counted"}
      onChange={(importance) => {
        onImportance(index, importance);
      }}
    />
  );

  return (
    <>
      <div className="hidden rounded-xl border md:block">
        <table className="w-full text-left">
          <caption className="border-b px-4 py-3 text-left text-sm text-muted-foreground">
            {explanation}
          </caption>
          <thead className="font-mono text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="w-[28%] px-4 py-2.5 font-medium">
                Requirement
              </th>
              <th scope="col" className="w-40 px-4 py-2.5 font-medium">
                Importance
              </th>
              <th scope="col" className="px-4 py-2.5 font-medium">
                Evidence
              </th>
              <th scope="col" className="w-32 px-4 py-2.5 font-medium">
                Match
              </th>
            </tr>
          </thead>
          {groups.map((group) => (
            <tbody key={group.match}>
              <tr className="border-t bg-muted">
                <th scope="rowgroup" colSpan={4} className={`px-4 py-2 ${groupHeading}`}>
                  {matchLabels[group.match]} · {group.rows.length}
                </th>
              </tr>
              {group.rows.map(({ row, index }) => (
                <tr key={index} className="border-t align-top">
                  <th scope="row" className="px-4 py-3.5 font-normal">
                    <Requirement text={row.text} label={row.importance} />
                  </th>
                  <td className="px-4 py-3">{select(row.text, index)}</td>
                  <td className="px-4 py-3.5">
                    <EvidenceList row={row} shown={3} />
                  </td>
                  <td className="px-4 py-3">
                    <MatchPill match={row.match} />
                  </td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>

      {/* No explanation line on phones: the group headings say the grouping, and each card's importance control
          says what it changes. */}
      <div className="flex flex-col gap-6 md:hidden">
        {groups.map((group) => {
          const headingId = `${ids}-${group.match}`;
          return (
            <section key={group.match} aria-labelledby={headingId} className="flex flex-col gap-3">
              <h3 id={headingId} className={groupHeading}>
                {matchLabels[group.match]} · {group.rows.length}
              </h3>
              <ul className="flex flex-col gap-3">
                {group.rows.map(({ row, index }) => (
                  <Card as="li" key={index} className="flex flex-col gap-3">
                    <div>
                      <Requirement text={row.text} label={row.importance} />
                    </div>
                    <EvidenceList row={row} shown={2} />
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      {/* Label and control on one line: a card is shorter, and at 20 cards that adds up. */}
                      <label className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
                        Importance
                        {select(row.text, index)}
                      </label>
                      <MatchPill match={row.match} />
                    </div>
                  </Card>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
