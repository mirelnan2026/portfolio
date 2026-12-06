import { readFile } from "node:fs/promises";
import { errorMessage } from "../cli";
import { matchCases } from "./match-cases";
import { comparisonText, tallyRun } from "./match-compare";
import type { MatchCallRecord } from "./match-verdict";

/** Reads a saved run's calls, leaving out the lines of requests that failed. */
async function records(file: string): Promise<MatchCallRecord[]> {
  const lines = (await readFile(file, "utf8")).split("\n").filter((line) => line.trim() !== "");
  return lines
    .map((line) => JSON.parse(line) as Partial<MatchCallRecord>)
    .filter((record): record is MatchCallRecord => record.message !== undefined);
}

/**
 * Compares two saved match runs with today's graders and checks, without the model or the database: what a prompt
 * change moved, requirement by requirement. Usage: `eval:job-match:compare <before.jsonl> <after.jsonl>`.
 */
async function main(): Promise<void> {
  const [before, after] = process.argv.slice(2);
  if (before === undefined || after === undefined) {
    throw new Error("Pass two saved runs: <before.jsonl> <after.jsonl>");
  }
  const text = comparisonText(
    tallyRun(await records(before), matchCases),
    tallyRun(await records(after), matchCases),
  );
  process.stdout.write(`before ${before}\nafter  ${after}\n\n${text}`);
}

main().catch((error: unknown) => {
  process.stderr.write(`${errorMessage(error)}\n`);
  process.exitCode = 1;
});
