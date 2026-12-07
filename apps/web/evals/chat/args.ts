import type { EvalModel } from "../budget";
import { modelOption, optionValue, repeatsOption } from "../cli";

export interface ChatRunArgs {
  model: EvalModel;
  repeats: number;
  /** The case ids to run, or "". */
  only: string;
  /** The priorities to run ("critical,major"), or "". With `--only` the two narrow each other. */
  priority: string;
  /** Print the plan and stop, without calling the model or the database. */
  dryRun: boolean;
}

/**
 * Reads the chat runner's options. No default can raise the cost (owner rule, 2026-12-06): the model and the cases
 * (`--only <ids>`, `--priority <levels>`, both together, or `--all`) are always written in the command, and repeats
 * default to one, the cheapest run. As in job match's runners, a run goes priority by priority: critical first.
 */
export function parseChatRunArgs(argv: readonly string[]): ChatRunArgs {
  const model = modelOption(argv);
  const only = optionValue(argv, "--only") ?? "";
  const priority = optionValue(argv, "--priority") ?? "";
  const all = argv.includes("--all");
  const narrowed = only.trim() !== "" || priority.trim() !== "";
  if (all === narrowed) {
    throw new Error("Pass the cases: --only <ids>, --priority <levels>, or --all");
  }
  return {
    model,
    repeats: repeatsOption(argv),
    only,
    priority,
    dryRun: argv.includes("--dry-run"),
  };
}
