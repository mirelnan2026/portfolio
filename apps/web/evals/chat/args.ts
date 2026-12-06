import type { EvalModel } from "../budget";
import { modelOption, optionValue, repeatsOption } from "../cli";

export interface ChatRunArgs {
  model: EvalModel;
  repeats: number;
  /** The case ids to run, or "" with `--all`. */
  only: string;
  /** Print the plan and stop, without calling the model or the database. */
  dryRun: boolean;
}

/**
 * Reads the chat runner's options. No default can raise the cost (owner rule, 2026-12-06): the model and the cases
 * (`--only <ids>` or `--all`) are always written in the command, and repeats default to one, the cheapest run.
 */
export function parseChatRunArgs(argv: readonly string[]): ChatRunArgs {
  const model = modelOption(argv);
  const only = optionValue(argv, "--only") ?? "";
  const all = argv.includes("--all");
  if (all === (only.trim() !== "")) {
    throw new Error("Pass the cases: --only <ids> or --all");
  }
  return { model, repeats: repeatsOption(argv), only, dryRun: argv.includes("--dry-run") };
}
