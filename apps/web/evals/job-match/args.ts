import type { EvalModel } from "../budget";

export interface RunArgs {
  model: EvalModel;
  repeats: number;
  only: string;
  priority: string;
  /** A saved results file to grade again without calling the model; null for a paid run. */
  regrade: string | null;
}

function value(argv: readonly string[], name: string): string | undefined {
  const index = argv.indexOf(name);
  if (index === -1) return undefined;
  const next = argv[index + 1];
  if (next === undefined || next.startsWith("--")) throw new Error(`${name} needs a value`);
  return next;
}

/**
 * Reads the runner's options. The model is always named, so a paid run never starts on a default. Sonnet runs only
 * with `--only` (ADR 0018: it costs about twenty times as much, and is kept for cases Haiku fails after a prompt
 * fix). Repeats default to two for a targeted run (`--only` or `--priority`) and three for a full one.
 */
export function parseRunArgs(argv: readonly string[]): RunArgs {
  const regrade = value(argv, "--regrade") ?? null;
  const only = value(argv, "--only") ?? "";
  const priority = value(argv, "--priority") ?? "";
  const model = value(argv, "--model");

  if (regrade !== null) {
    return { model: "claude-haiku-5-5", repeats: 1, only, priority, regrade };
  }
  if (model !== "claude-haiku-5-5" && model !== "claude-sonnet-5-5") {
    throw new Error("Pass --model claude-haiku-5-5 or --model claude-sonnet-5-5");
  }
  if (model === "claude-sonnet-5-5" && only.trim() === "") {
    throw new Error("Sonnet runs only with --only: name the cases Haiku failed");
  }

  const rawRepeats = value(argv, "--repeats");
  const targeted = only.trim() !== "" || priority.trim() !== "";
  const repeats = rawRepeats === undefined ? (targeted ? 2 : 3) : Number(rawRepeats);
  if (!Number.isInteger(repeats) || repeats < 1) {
    throw new Error("--repeats must be a whole number, 1 or more");
  }
  return { model, repeats, only, priority, regrade: null };
}
