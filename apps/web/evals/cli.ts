import type { EvalModel } from "./budget";

/**
 * The value written after an option (`--only a,b`), undefined when the option is absent. An option written without
 * its value stops the run instead of falling back to a default, so a typo never widens what a paid run does.
 */
export function optionValue(argv: readonly string[], name: string): string | undefined {
  const index = argv.indexOf(name);
  if (index === -1) return undefined;
  const next = argv[index + 1];
  if (next === undefined || next.startsWith("--")) throw new Error(`${name} needs a value`);
  return next;
}

/**
 * The repeats a run asks for. One when none is given: the cheapest run, so a missing option can only cost less than
 * intended (owner rule, 2026-12-06: no default raises the cost).
 */
export function repeatsOption(argv: readonly string[]): number {
  const raw = optionValue(argv, "--repeats");
  const repeats = raw === undefined ? 1 : Number(raw);
  if (!Number.isInteger(repeats) || repeats < 1) {
    throw new Error("--repeats must be a whole number, 1 or more");
  }
  return repeats;
}

/** The models a runner accepts: those with a price, so every call is counted against the budget. */
const runnerModels = [
  "claude-haiku-5-5",
  "claude-sonnet-5-5",
] as const satisfies readonly EvalModel[];

/** The model a paid run uses, always written in the command: none is assumed. */
export function modelOption(argv: readonly string[]): EvalModel {
  const model = optionValue(argv, "--model");
  const known = runnerModels.find((item) => item === model);
  if (known === undefined) {
    throw new Error(`Pass ${runnerModels.map((item) => `--model ${item}`).join(" or ")}`);
  }
  return known;
}

/**
 * The cases named with `--only` ("a, b"), in the set's order, or all of them for an empty value. An unknown id stops
 * the run, so a typo cannot pass as a smaller run.
 */
export function selectById<T extends { id: string }>(only: string, cases: readonly T[]): T[] {
  if (only.trim() === "") return [...cases];
  const ids = only.split(",").map((id) => id.trim());
  const unknown = ids.filter((id) => !cases.some((item) => item.id === id));
  if (unknown.length > 0) throw new Error(`Unknown case ids: ${unknown.join(", ")}`);
  return cases.filter((item) => ids.includes(item.id));
}

/**
 * The plan a runner prints before its first call: everything that sets the cost, so the run does what the command
 * shows. With `--dry-run` it also lists the cases, and the runner stops there.
 */
export function planText(plan: {
  ids: readonly string[];
  repeats: number;
  model: EvalModel;
  capUsd: number;
  unit: "calls" | "questions";
  dryRun: boolean;
}): string {
  if (plan.ids.length === 0) throw new Error("No case matches the options given");
  const calls = plan.ids.length * plan.repeats;
  const head = `${String(plan.ids.length)} cases x ${String(plan.repeats)} repeats = ${String(calls)} ${plan.unit} on ${plan.model}, stopping at $${plan.capUsd.toFixed(2)}\n`;
  return plan.dryRun ? `${head}${plan.ids.join(", ")}\ndry run: no call made\n` : head;
}

/** How far a run has got: calls made so far, out of the calls it plans, the failed ones included. */
export interface Progress {
  done: number;
  planned: number;
}

/**
 * The progress as both runners print it, "(7/120)", padded so the columns after it stay aligned up to "(999/999)":
 * a long run can be followed while it runs.
 */
export function progressLabel({ done, planned }: Progress): string {
  return `(${String(done)}/${String(planned)})`.padEnd(9);
}

/** The questions graded so far, the current one included, and how many of them passed. */
export interface PassCount {
  passed: number;
  total: number;
}

/**
 * The share of the questions graded so far that passed, rounded down (96 for 159 of 165, never 100 while one
 * failed), so a long run shows where it is heading before the summary: "PASS % (96)", padded to the width of
 * "PASS % (100)" so the columns stay aligned. Both runners print it right after the progress; a failed request or a measured case is not
 * graded.
 */
export function passRateLabel({ passed, total }: PassCount): string {
  const percent = total === 0 ? 0 : Math.floor((passed * 100) / total);
  return `PASS % (${String(percent)})`.padEnd(12);
}

/** The text of anything thrown: an Error's message, or the value itself. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * The line for a request that failed (network, rate limit, timeout), with the progress, so it lines up with the
 * verdicts and the run goes on to the next case.
 */
export function errorLine(fields: {
  progress: Progress;
  id: string;
  run: number;
  message: string;
}): string {
  return `ERROR ${progressLabel(fields.progress)} ${fields.id} #${String(fields.run)} ${fields.message}\n`;
}
