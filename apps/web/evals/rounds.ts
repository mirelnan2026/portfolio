/**
 * The order of a run's calls: every case once, then every case again, one round per repeat. Asked back to back, the
 * same case came back with the same levels more often than when asked minutes apart (32 against 28 of 38 cases,
 * 2026-12-11), so repeats run in rounds to read the model's variation, not one moment of it. The cost is the same.
 */
export function rounds<T>(cases: readonly T[], repeats: number): { evalCase: T; run: number }[] {
  const calls: { evalCase: T; run: number }[] = [];
  for (let run = 1; run <= repeats; run++) {
    for (const evalCase of cases) calls.push({ evalCase, run });
  }
  return calls;
}
