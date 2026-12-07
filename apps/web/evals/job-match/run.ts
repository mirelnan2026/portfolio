import { appendFile, mkdir, readFile } from "node:fs/promises";
import Anthropic from "@anthropic-ai/sdk";
import { cleanDescription } from "@mirelnan/ai";
import { extractRequest } from "../../src/features/job-match/extract";
import { BudgetGuard, costOf } from "../budget";
import { parseRunArgs } from "./args";
import { extractCases } from "./extract-cases";
import { errorLine, errorMessage, planText, progressLabel, selectById } from "../cli";
import { selectByPriority } from "../priority";
import type { ExtractCase } from "./graders";
import { type CallRecord, judgeCall, summary, type Verdict, verdictLine } from "./verdict";

/** The runner stops at $0.50 a run, so the last call cannot pass it by much (ADR 0018, the feature's eval budget). */
const budgetLimitUsd = 0.5;
/** One extract call that takes longer is abandoned, so a hung request cannot hold the run. */
const requestTimeoutMs = 60_000;
/** Where each run's raw responses go, one JSON line per call. Git ignores this folder. */
const resultsDir = new URL("./results/", import.meta.url);

function caseById(id: string): ExtractCase | undefined {
  return extractCases.find((item) => item.id === id);
}

/** Grades a saved run again with today's graders and reader, without calling the model: a grader fix costs nothing. */
async function regrade(file: string): Promise<void> {
  const lines = (await readFile(file, "utf8")).split("\n").filter((line) => line.trim() !== "");
  const verdicts: Verdict[] = [];
  for (const [index, line] of lines.entries()) {
    const progress = { done: index + 1, planned: lines.length };
    const record = JSON.parse(line) as Partial<CallRecord> & { error?: string };
    if (record.error !== undefined) {
      process.stdout.write(
        errorLine({ progress, id: record.id ?? "?", run: record.run ?? 0, message: record.error }),
      );
      continue;
    }
    if (record.message === undefined || record.id === undefined) continue;
    const evalCase = caseById(record.id);
    if (evalCase === undefined) {
      process.stdout.write(
        `SKIP  ${progressLabel(progress)} ${record.id}: no such case any more\n`,
      );
      continue;
    }
    const verdict = judgeCall(evalCase, record as CallRecord);
    verdicts.push(verdict);
    process.stdout.write(verdictLine(verdict, record.seconds ?? 0, progress));
  }
  process.stdout.write(`\nregraded ${file}\n${summary(verdicts)}`);
}

async function main(): Promise<void> {
  const args = parseRunArgs(process.argv.slice(2));
  if (args.regrade !== null) {
    await regrade(args.regrade);
    return;
  }

  if (args.effort !== null) {
    throw new Error(
      "--effort is for the match runner: extract's effort is its own experiment (ADR 0018)",
    );
  }
  const cases = selectByPriority(args.priority, selectById(args.only, extractCases));
  // Everything that sets the cost, printed before the first call: what the command says is what runs.
  process.stdout.write(
    planText({
      ids: cases.map(({ id }) => id),
      repeats: args.repeats,
      model: args.model,
      capUsd: budgetLimitUsd,
      unit: "calls",
      dryRun: args.dryRun,
    }),
  );
  if (args.dryRun) return;
  const client = new Anthropic();
  const budget = new BudgetGuard(budgetLimitUsd);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  await mkdir(resultsDir, { recursive: true });
  const resultsFile = new URL(`extract-${args.model}-${stamp}.jsonl`, resultsDir);
  const verdicts: Verdict[] = [];
  const planned = cases.length * args.repeats;
  let done = 0;

  try {
    for (const evalCase of cases) {
      for (let run = 1; run <= args.repeats; run++) {
        if (budget.exhausted) {
          process.stdout.write(`budget reached at $${budget.total.toFixed(4)}, stopping\n`);
          return;
        }
        // Counted before the call, so a failed request moves the progress on too.
        done += 1;
        const progress = { done, planned };
        try {
          const startedAt = Date.now();
          const message = await client.messages.create(
            // Cleaned as the route cleans it, so the model reads what production sends.
            extractRequest(cleanDescription(evalCase.description), args.model),
            { timeout: requestTimeoutMs },
          );
          budget.add(costOf(args.model, message.usage));
          const record: CallRecord = {
            model: args.model,
            id: evalCase.id,
            run,
            seconds: (Date.now() - startedAt) / 1000,
            message,
          };
          // The raw response is saved before it is judged, so a grader that throws loses nothing.
          await appendFile(resultsFile, `${JSON.stringify(record)}\n`);
          const verdict = judgeCall(evalCase, record);
          verdicts.push(verdict);
          process.stdout.write(verdictLine(verdict, record.seconds, progress));
        } catch (error) {
          // One failed request (network, rate limit, timeout) must not lose the other cases' results.
          const message = errorMessage(error);
          process.stdout.write(errorLine({ progress, id: evalCase.id, run, message }));

          await appendFile(
            resultsFile,
            `${JSON.stringify({ model: args.model, id: evalCase.id, run, error: message })}\n`,
          );
        }
      }
    }
  } finally {
    process.stdout.write(
      `\n${summary(verdicts)}spent $${budget.total.toFixed(4)} on ${args.model}\nresponses saved to ${resultsFile.pathname}\n`,
    );
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${errorMessage(error)}\n`);
  process.exitCode = 1;
});
