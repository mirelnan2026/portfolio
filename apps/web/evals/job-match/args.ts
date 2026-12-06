import { type MatchEffort, matchEfforts } from "../../src/features/job-match/match";
import type { EvalModel } from "../budget";
import { modelOption, optionValue as value, repeatsOption } from "../cli";

export interface RunArgs {
  model: EvalModel;
  repeats: number;
  only: string;
  priority: string;
  /**
   * The match call's effort for an experiment (`--effort high`); null runs production's setting. Extract takes none:
   * its effort is measured on its own, after its baseline (ADR 0018).
   */
  effort: MatchEffort | null;
  /** Print the plan and stop, without calling the model. */
  dryRun: boolean;
  /** A saved results file to grade again without calling the model; null for a paid run. */
  regrade: string | null;
}

/**
 * Reads the runner's options. No default can raise the cost (owner rule, 2026-12-06): the model and the cases are
 * always written in the command, and repeats default to one, the cheapest run. The
 * cases are `--only <ids>`, `--priority <levels>` (both together narrow each other) or `--all`. Sonnet runs only with
 * `--only` (ADR 0018: it costs about twenty times as much, and is kept for cases Haiku fails after a prompt fix).
 */
export function parseRunArgs(argv: readonly string[]): RunArgs {
  const regrade = value(argv, "--regrade") ?? null;
  const only = value(argv, "--only") ?? "";
  const priority = value(argv, "--priority") ?? "";
  const dryRun = argv.includes("--dry-run");

  const rawEffort = value(argv, "--effort");
  const effort =
    rawEffort === undefined ? null : (matchEfforts.find((item) => item === rawEffort) ?? null);
  if (rawEffort !== undefined && effort === null) {
    throw new Error(`--effort must be ${matchEfforts.join(" or ")}`);
  }

  if (regrade !== null) {
    return {
      model: "claude-haiku-5-5",
      repeats: 1,
      only,
      priority,
      effort: null,
      dryRun: false,
      regrade,
    };
  }
  const model = modelOption(argv);

  const all = argv.includes("--all");
  const narrowed = only.trim() !== "" || priority.trim() !== "";
  if (all === narrowed) {
    throw new Error("Pass the cases: --only <ids>, --priority <levels>, or --all");
  }
  if (model === "claude-sonnet-5-5" && only.trim() === "") {
    throw new Error("Sonnet runs only with --only: name the cases Haiku failed");
  }

  return { model, repeats: repeatsOption(argv), only, priority, effort, dryRun, regrade: null };
}
