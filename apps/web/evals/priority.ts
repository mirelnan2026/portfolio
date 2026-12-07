/**
 * How much a case matters, shared by every evaluation (ADR 0018): a critical case passes every repeat, a major one
 * fails at most now and then, a medium or minor one may fail when the answer does not mislead. Runs go in this order,
 * critical first, so a cheap run finds what blocks before the rest is paid for; minor cases are dropped first when the
 * budget runs short.
 */
export const casePriorities = ["critical", "major", "medium", "minor"] as const;
export type CasePriority = (typeof casePriorities)[number];

/**
 * The cases at the priorities given with `--priority` ("critical,major"), all of them when none is given. An unknown
 * priority stops the run.
 */
export function selectByPriority<T extends { priority: CasePriority }>(
  raw: string,
  cases: readonly T[],
): T[] {
  if (raw.trim() === "") return [...cases];
  const asked = raw.split(",").map((item) => item.trim());
  const unknown = asked.filter((item) => !(casePriorities as readonly string[]).includes(item));
  if (unknown.length > 0) throw new Error(`Unknown priorities: ${unknown.join(", ")}`);
  return cases.filter(({ priority }) => asked.includes(priority));
}

/**
 * One summary line per priority that ran, in priority order: "  critical               12/12". Priorities with no
 * case in the run are left out.
 */
export function priorityLines<T extends { priority: CasePriority }>(
  results: readonly T[],
  passed: (result: T) => boolean,
): string[] {
  return casePriorities.flatMap((priority) => {
    const level = results.filter((result) => result.priority === priority);
    if (level.length === 0) return [];
    const count = level.filter(passed).length;
    return [`  ${priority.padEnd(22)} ${String(count)}/${String(level.length)}`];
  });
}
