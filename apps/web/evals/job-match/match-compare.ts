import type { MatchLevel, SentRequirement } from "@mirelnan/ai";
import { readMatch } from "../../src/features/job-match/match";
import { gradeMatch, type MatchCase, sentRequirements } from "./match-graders";
import { restoreEvidence, type MatchCallRecord } from "./match-verdict";

/** What one call gave a requirement: its level after the server's check, or the failure that rejected the call. */
type Outcome = MatchLevel | "failed";

/** One run summed per case: how many calls passed today's graders, and each requirement's outcomes in order. */
export interface CaseTally {
  calls: number;
  passed: number;
  /** Requirement text → how many calls gave each outcome. */
  outcomes: Map<string, Map<Outcome, number>>;
  /**
   * The case's requirements changed after this run, which did not save what it sent: its answers no longer line up
   * with today's requirements, so its levels are not compared.
   */
  changed: boolean;
}

/**
 * Sums a saved run per case with today's graders and checks. Each requirement is named by the text the call was sent
 * (saved since the comparison exists), or by the case's text today for older records. A case that no longer exists
 * is left out.
 */
export function tallyRun(
  records: readonly MatchCallRecord[],
  cases: readonly MatchCase[],
): Map<string, CaseTally> {
  const tallies = new Map<string, CaseTally>();
  for (const record of records) {
    const evalCase = cases.find(({ id }) => id === record.id);
    if (evalCase === undefined) continue;
    const sent: readonly SentRequirement[] = record.sent ?? sentRequirements(evalCase);
    const outcome = readMatch(record.message, sent, restoreEvidence(record.evidence));
    const tally: CaseTally = tallies.get(record.id) ?? {
      calls: 0,
      passed: 0,
      outcomes: new Map<string, Map<Outcome, number>>(),
      changed: false,
    };
    tally.calls += 1;
    if (record.sent === undefined && !outcome.ok && outcome.failure === "unanswered-requirement") {
      tally.changed = true;
      tallies.set(record.id, tally);
      continue;
    }
    if (gradeMatch(evalCase, outcome).length === 0) tally.passed += 1;
    sent.forEach(({ requirement }, index) => {
      const level: Outcome = outcome.ok ? (outcome.matches[index]?.match ?? "failed") : "failed";
      const counts = tally.outcomes.get(requirement.text) ?? new Map<Outcome, number>();
      counts.set(level, (counts.get(level) ?? 0) + 1);
      tally.outcomes.set(requirement.text, counts);
    });
    tallies.set(record.id, tally);
  }
  return tallies;
}

const order: readonly Outcome[] = ["strong", "partial", "missing", "failed"];

/** "strong 2, partial 1": a requirement's outcomes as shares of its calls, in a fixed order. */
function outcomesText(counts: ReadonlyMap<Outcome, number> | undefined): string {
  if (counts === undefined) return "not sent";
  return order
    .filter((level) => (counts.get(level) ?? 0) > 0)
    .map((level) => `${level} ${String(counts.get(level))}`)
    .join(", ");
}

/** The same outcomes as shares, so runs with different repeats compare: 2 of 3 and 1 of 1 differ. */
function shares(counts: ReadonlyMap<Outcome, number> | undefined): string {
  if (counts === undefined) return "";
  const total = [...counts.values()].reduce((sum, value) => sum + value, 0);
  return order.map((level) => ((counts.get(level) ?? 0) / total).toFixed(2)).join("/");
}

/**
 * Two runs side by side, per case in which both ran: the pass rate of each, and every requirement whose outcomes moved
 * (as shares of its calls, so a run of 3 repeats compares with a run of 1). Cases in only one run are named once.
 */
export function comparisonText(
  before: ReadonlyMap<string, CaseTally>,
  after: ReadonlyMap<string, CaseTally>,
): string {
  const lines: string[] = [];
  let moved = 0;
  for (const [id, a] of before) {
    const b = after.get(id);
    if (b === undefined) continue;
    const rate = (tally: CaseTally) => `${String(tally.passed)}/${String(tally.calls)}`;
    const changes: string[] = [];
    if (a.changed || b.changed) {
      lines.push(`${id.padEnd(26)} requirements changed since the earlier run: not compared`);
      continue;
    }
    const texts = new Set([...a.outcomes.keys(), ...b.outcomes.keys()]);
    for (const text of texts) {
      if (shares(a.outcomes.get(text)) === shares(b.outcomes.get(text))) continue;
      changes.push(
        `    ${text}: ${outcomesText(a.outcomes.get(text))} -> ${outcomesText(b.outcomes.get(text))}`,
      );
    }
    moved += changes.length;
    lines.push(`${id.padEnd(26)} passed ${rate(a).padStart(5)} -> ${rate(b)}`, ...changes);
  }
  const onlyBefore = [...before.keys()].filter((id) => !after.has(id));
  const onlyAfter = [...after.keys()].filter((id) => !before.has(id));
  if (onlyBefore.length > 0) lines.push(`only before: ${onlyBefore.join(", ")}`);
  if (onlyAfter.length > 0) lines.push(`only after: ${onlyAfter.join(", ")}`);
  lines.push(`${String(moved)} requirements answered differently`);
  return `${lines.join("\n")}\n`;
}
