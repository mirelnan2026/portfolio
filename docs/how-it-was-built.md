# How this project was built

This site was built with an AI coding agent, [Claude Code](https://claude.com/claude-code), in a spec-driven way:
I write and review the specification, the agent writes the code from it, and nothing reaches production without my
review. This page describes that way of working, the guardrails around it, and what it taught me. The site's own
"How I work" section states the same three steps, from the same source.

In numbers: the first commit on 2026-11-03, the chat live on 2026-12-01, and in that first month about 60 pull
requests and 17 architecture decision records.

## The three steps

1. **Specify.** I write the specification and it is reviewed before any code exists, so mistakes are caught there,
   not in the code.
2. **Implement.** I drive the implementation through the agent, which produces the code from the specification.
3. **Own the result.** Review, verification and release stay with me.

## The specification lives in the repository

The specification is not a document written once at the start. It is a set of files that change with every
decision, and the agent reads them at the start of every session:

- **[`CLAUDE.md`](../CLAUDE.md)**: the rules of the project (architecture, conventions, accessibility, security,
  SEO, content rules), written for the agent and readable by anyone. It is public on purpose, as evidence of the
  workflow. A rule that changes is changed there in the same pull request as the code.
- **[Architecture decision records](adr/)**: each significant decision with its context, the alternatives and the
  consequences. They are never edited: a changed decision gets a new record that supersedes the old one, so the
  history of the reasoning stays (the source chips went through two, [0015](adr/0015-source-chips-from-native-citations.md)
  rejected after measuring and [0016](adr/0016-source-chips-from-named-records.md) shipped).
- **[`README.md`](../README.md)**, one README per package, the [runbook](runbook.md) and the
  [monitoring guide](monitoring.md): what a reader, a contributor or the operator needs.
- **A private file per machine**, git-ignored, holds what must not be public: local paths, the list of topics kept
  out of the content, account details.
- **A working plan** outside the repository holds the stages, the next steps and a handoff note at the end of each
  session, so a new session starts from where the last one stopped.

## Division of work

| The agent                                                               | Me                                                                          |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| writes all the code: source, configuration, data, tests, e2e, docs      | decides architecture, security and content questions                        |
| proposes each design decision as a short question with a recommendation | answers it, or asks for alternatives                                        |
| runs the checks: typecheck, lint, unit and e2e tests, formatting        | runs installs, generators and anything that costs money (model evaluations) |
| reports each step in a fixed shape (below)                              | reads the diff, commits, opens the pull request, checks the preview, merges |

Rules that keep it reviewable:

- **Small steps:** a step touches about three to five files and ends with its own commit; a larger change is split
  so each part can be read in a few minutes.
- **One branch per step**, merged through a pull request after CI and the preview deployment look right. A push to
  `main` is a production deploy, and the branch rules make a pull request the only way in.
- **Ask before deciding:** what is trusted or signed, where a boundary sits, a changed decision record. Names,
  helpers and internal structure the agent decides alone and reports.
- **Every step is reported the same way:** a short summary, the problem it solves, each changed file with what was
  done and why, what the review found (edge cases, mutation checks), the checks with their output, and the exact
  files to stage with the commit message.

Commits carry no AI attribution line: this page is the disclosure, for the whole repository.

## A skill for reviewing its own work

The agent runs a review skill (`step-review`, a reusable instruction file shared across my projects) before it
reports any step. A step is not done when the tests pass; it is done when the tests would fail for the bugs that
matter:

1. **Read the tests against the code:** every branch of the new code has a test that reaches it, and every test
   asserts the behaviour it is named after.
2. **Hunt the edge cases** from a fixed list: shapes of data, missing and repeated items, order, time and failure,
   input that is not ours (links, HTML, regexes, log lines), text matching, UI states, browser differences, and the
   installed library's real behaviour rather than memory of it.
3. **Add the missing tests, then fix the code.**
4. **Mutation-check the key lines:** break the guard or the check on purpose, run the tests, record which one
   failed, restore the file and confirm it is identical. A mutation nothing catches means a missing test.
5. **Run every check**, and report failures as they are.

More skills of the same kind are planned (an evaluation experiment, a decision record, an accessibility e2e step,
repository guardrails), written once a pattern has repeated enough to be worth fixing in writing.

## Guardrails that do not depend on trusting the agent

The process assumes the agent can be wrong, and lets tools catch it:

- **Types and lint:** TypeScript `strict` with `noUncheckedIndexedAccess`; ESLint with strict accessibility rules
  and import rules that keep the layers apart and the web app's features out of each other (a tested rule, ADR 0020).
- **Tests:** unit tests next to the code, table-driven; end-to-end tests with an accessibility scan (axe) in light
  and dark themes, on a desktop and a phone viewport; a contrast test over every colour pair.
- **CI on every push:** a frozen lockfile, an audit, formatting, migrations, seed, lint, typecheck, tests, build and
  the end-to-end run, against a throwaway database.
- **Git hooks:** a secret scan, formatting and lint before each commit, and a check that private terms never enter
  the content.
- **Supply chain:** a new dependency version must be at least seven days old; actions pinned to a commit.
- **Content:** every claim about me points to a registered source; the chat answers only from tool results over the
  database and says "not in the CV" otherwise.
- **A preview deployment** of every pull request is checked before it is merged.

## Building the AI feature

The chat was built the same way, with one addition: its behaviour is measured, not assumed.

- **Evaluations as code:** a set of questions with what a good answer must and must not do, graded by code, never
  by another model. Every answer of a run is read, not only the failures: a grader that accepts a wrong answer is a
  bug too.
- **One variable per change:** a setting that changes the model's behaviour is its own experiment. A lower effort
  setting, bundled with an unrelated fix, once broke the English-only rule; measured alone, it was rejected.
- **Decisions from measurements:** the model, the effort, the token limit and the way sources are cited were each
  measured before they were chosen, and [`chat.md`](chat.md) records the numbers.
- **What worked, and what it costs:** the techniques that improved the answers are in
  [`answer-quality.md`](answer-quality.md), and how the cost of the chat, job match and the evaluations is kept low
  in [`ai-costs.md`](ai-costs.md).
- **A manual pass on a preview** before each AI feature's launch ([`chat-preview-test.md`](chat-preview-test.md),
  [`job-match-preview-test.md`](job-match-preview-test.md)): real use of the preview deployment, each finding turned
  into a test, a rule or an evaluation case. Job match launched only once every finding of its first pass (what it
  extracted, how it matched, how the result read) was resolved.
- **After launch,** the [monitoring guide](monitoring.md) turns what the logs and counters show into the same loop:
  reproduce, add a case, fix one layer, measure.

## Lessons

- **The specification has to say what to do, not only what not to do.** "Never say he has no current role" made
  three answers in five open with that phrase; saying what to answer instead fixed it. The same holds for the agent's
  rules as for the chat's prompt.
- **A reproduction beats a plausible explanation.** A logging warning was first blamed on the error monitor; a
  local reproduction showed it came from the model SDK's tracing, and the fix was one option there.
- **Build-time checks catch what review misses.** A feature flag written as `&&` instead of a ternary still shipped
  the hidden button's code; a build with the flag off, searched for the feature's text, is now part of the rule.
- **Small steps are what make review real.** A diff that can be read in a few minutes gets read; a large one gets
  skimmed.

## Learning while building

This is also a learning project. Part of the stack was new to me (Tailwind, shadcn/ui, Vercel, Neon and the AI
stack: the Claude API, tool use, evaluations, MCP), so every step came with an explanation: the problem it solves,
the concepts behind it, the alternatives and why this one, and a few questions to check my understanding. The goal
was not only a working site, but one where I can explain and defend every line.
