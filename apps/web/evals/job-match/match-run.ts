import { appendFile, mkdir, readFile } from "node:fs/promises";
import Anthropic from "@anthropic-ai/sdk";
import { type EvidenceList, loadEvidence } from "@mirelnan/ai";
import { createDrizzleRepositories } from "@mirelnan/db";
import { toYearMonth } from "@mirelnan/domain";
import { matchRequest, matchRequestSettings } from "../../src/features/job-match/match";
import { BudgetGuard, costOf } from "../budget";
import { errorLine, errorMessage, planText, progressLabel, selectById } from "../cli";
import { connectAsReader } from "../reader-database";
import { parseRunArgs } from "./args";
import { selectByPriority } from "../priority";
import { matchCases } from "./match-cases";
import { factsHold, type MatchCase, sentRequirements } from "./match-graders";
import { judgeMatchCall, type MatchCallRecord, saveEvidence } from "./match-verdict";
import { summary, type Verdict, verdictLine } from "./verdict";

/** The runner stops at $0.50 a run, as extract's does (ADR 0018, the feature's eval budget). */
const budgetLimitUsd = 0.5;
/** One match call that takes longer is abandoned, so a hung request cannot hold the run. */
const requestTimeoutMs = 60_000;
/** Where each run's raw responses go, one JSON line per call. Git ignores this folder. */
const resultsDir = new URL("./results/", import.meta.url);

/** Grades a saved run again with today's graders and checks, without calling the model or the database. */
async function regrade(file: string): Promise<void> {
  const lines = (await readFile(file, "utf8")).split("\n").filter((line) => line.trim() !== "");
  const verdicts: Verdict[] = [];
  for (const [index, line] of lines.entries()) {
    const progress = { done: index + 1, planned: lines.length };
    const record = JSON.parse(line) as Partial<MatchCallRecord> & { error?: string };
    if (record.error !== undefined) {
      process.stdout.write(
        errorLine({ progress, id: record.id ?? "?", run: record.run ?? 0, message: record.error }),
      );
      continue;
    }
    if (record.message === undefined || record.id === undefined || record.evidence === undefined) {
      continue;
    }
    const evalCase = matchCases.find(({ id }) => id === record.id);
    if (evalCase === undefined) {
      process.stdout.write(
        `SKIP  ${progressLabel(progress)} ${record.id}: no such case any more\n`,
      );
      continue;
    }
    const verdict = judgeMatchCall(evalCase, record as MatchCallRecord);
    verdicts.push(verdict);
    process.stdout.write(verdictLine(verdict, record.seconds ?? 0, progress));
  }
  process.stdout.write(`\nregraded ${file}\n${summary(verdicts)}`);
}

/** The selected cases whose facts hold today; the others are STALE, reported and never sent. */
function freshCases(
  cases: readonly MatchCase[],
  evidence: EvidenceList,
): { fresh: MatchCase[]; stale: string[] } {
  const fresh: MatchCase[] = [];
  const stale: string[] = [];
  for (const evalCase of cases) {
    const check = factsHold(evalCase.relies, evidence);
    if (check.holds) fresh.push(evalCase);
    else stale.push(`STALE ${evalCase.id}: ${check.reason}`);
  }
  return { fresh, stale };
}

async function main(): Promise<void> {
  const args = parseRunArgs(process.argv.slice(2));
  if (args.regrade !== null) {
    await regrade(args.regrade);
    return;
  }
  const selected = selectByPriority(args.priority, selectById(args.only, matchCases));
  // Written into the plan, the results file's name and every record, so a run at another effort is never mistaken
  // for production's.
  const effort = args.effort ?? matchRequestSettings.effort;
  const effortLine = `effort ${effort}${effort === matchRequestSettings.effort ? " (production)" : " (experiment; production is " + matchRequestSettings.effort + ")"}\n`;
  if (args.dryRun) {
    // A dry run reaches neither the database nor the model: the plan is the selected cases.
    process.stdout.write(effortLine);
    process.stdout.write(
      planText({
        ids: selected.map(({ id }) => id),
        repeats: args.repeats,
        model: args.model,
        capUsd: budgetLimitUsd,
        unit: "calls",
        dryRun: true,
      }),
    );
    return;
  }

  const connection = await connectAsReader(process.env.DATABASE_URL);
  let evidence: EvidenceList;
  try {
    evidence = await loadEvidence(
      createDrizzleRepositories(connection.db),
      toYearMonth(new Date()),
    );
  } finally {
    await connection.close();
  }
  const { fresh, stale } = freshCases(selected, evidence);
  for (const line of stale) process.stdout.write(`${line}\n`);
  // Everything that sets the cost, printed before the first call: stale cases are not in it.
  process.stdout.write(effortLine);
  process.stdout.write(
    planText({
      ids: fresh.map(({ id }) => id),
      repeats: args.repeats,
      model: args.model,
      capUsd: budgetLimitUsd,
      unit: "calls",
      dryRun: false,
    }),
  );

  const client = new Anthropic();
  const budget = new BudgetGuard(budgetLimitUsd);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  await mkdir(resultsDir, { recursive: true });
  const resultsFile = new URL(`match-${args.model}-${effort}-${stamp}.jsonl`, resultsDir);
  const saved = saveEvidence(evidence);
  const verdicts: Verdict[] = [];
  const planned = fresh.length * args.repeats;
  let done = 0;

  try {
    for (const evalCase of fresh) {
      for (let run = 1; run <= args.repeats; run++) {
        if (budget.exhausted) {
          process.stdout.write(`budget reached at $${budget.total.toFixed(4)}, stopping\n`);
          return;
        }
        done += 1;
        const progress = { done, planned };
        try {
          const startedAt = Date.now();
          const sent = sentRequirements(evalCase);
          const message = await client.messages.create(
            matchRequest(sent, evidence, args.model, effort),
            {
              timeout: requestTimeoutMs,
            },
          );
          budget.add(costOf(args.model, message.usage));
          const record: MatchCallRecord = {
            model: args.model,
            id: evalCase.id,
            run,
            seconds: (Date.now() - startedAt) / 1000,
            evidence: saved,
            effort,
            sent,
            message,
          };
          // The raw response is saved before it is judged, so a grader that throws loses nothing.
          await appendFile(resultsFile, `${JSON.stringify(record)}\n`);
          const verdict = judgeMatchCall(evalCase, record);
          verdicts.push(verdict);
          process.stdout.write(verdictLine(verdict, record.seconds, progress));
        } catch (error) {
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
