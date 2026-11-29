# 0015. Source chips come from the API's citations, not from the model's text

- Status: Rejected (2026-11-29, by the measurements below); chips come from [0016](0016-source-chips-from-named-records.md)
- Date: 2026-11-29
- Extends: [0012](0012-signed-tools-per-turn.md)

## Context

Each chat answer should end with chips that link to the part of the page it came from: "JWP Connatix · Senior
Frontend Engineer" linking to `#experience-jwp-connatix`, a skill linking to `?skill=angular#skills`. A chip is a claim
that the answer rests on that record, so it must name records the answer actually used, and a visitor must not be able
to add one.

The signed answer already names the **tools** it was written from (ADR 0012). A tool name is not enough for a link:
`list_experiences` returns every role, so chips from it would list all of them for a question about one.

Asking the model to name its sources in the text was tried and removed: it wrote "(sourceSlug: cv)" into the answer
the visitor reads, and a grader now fails every case that does it.

The Messages API has a native mechanism for this. A tool result can be a list of `search_result` blocks, each with a
`source`, a `title` and its text, with citations enabled. The model then cites them: the answer comes back as text
blocks, and a cited block carries `citations` that name the `source` it relies on. The citation is produced by the API,
not written by the model, so it cannot appear in the answer's text.

## Decision

- **Tool results become search results, one block per record.** A shared function in `@mirelnan/ai`,
  `toolResultContent(name, result)`, turns each successful tool result into `search_result` blocks with
  `citations: { enabled: true }`. Each block's text is the record's JSON exactly as the tool returns it today, so the
  model reads the same data; only its packaging changes. Sources are stable ids built from slugs:
  `profile`, `experience:<slug>`, `project:<slug>`, `skill:<slug>`, `case-study:<slug>`, `workflow`. A failed call and
  an empty result stay the JSON text they are now. The chat loop and the evaluation runner both use the function, so
  the evaluations measure what production sends.
- **Step 1 is a measured experiment with one variable**: only the packaging changes, with no prompt, effort or model
  change. Targeted runs (`--only`) first, then the full five-repeat baseline. It must keep 180 of 180, and the runner
  reports how many answers carry citations. If the quality drops or the model does not cite, this ADR is rejected and
  the chips are reconsidered.
- **Step 2 turns citations into chips.** The server keeps the cited sources that were offered in **this** turn's tool
  results (a source that was not returned is not evidence), each once, in order of first citation. It resolves each id
  to a label and a link from the repositories: the model never writes a label or a URL. The list is signed with the
  answer as `sources`, next to `tools` (ADR 0012), so a visitor cannot add or change a chip. The browser renders them
  as links under the answer, in the list named "Sources" from the design.
- **The record is the experience, not the phase, for now.** `get_experience` returns one record per role, so a chip
  names the role. A chip per phase ("JWP Connatix · Content management suite") would split that record, which changes
  what the model reads: it is a separate measured change.

## Alternatives considered

- **Chips for every record the tools returned.** Needs no model change, but `list_experiences` and `list_skills`
  return everything, so most answers would show chips for records they never used.
- **The model writes source ids**, in its text or in a final "cite" tool call. Rejected: in the text it reached the
  visitor once already, and a separate tool call adds a round trip and relies on the model to remember it.
- **Chips from the tool names alone** (what ADR 0012 signs). Cannot link to a record.

## Consequences

- (+) Each chip names a record the model cited, from a result returned in the same turn, with a label and link
  built by the server and signed.
- (+) The answer text stays free of ids: the grader that fails on a source slug in the text keeps holding.
- (−) Tool results are larger: one block per record, with a source and a title, instead of one JSON string.
- (−) The signed fields change again, so the open conversations are dropped once, as with a key rotation.
- (−) Citations depend on the model citing well; the evaluation runner has to track it, as it tracks the
  `<sources>` tag.

## Outcome: rejected

Step 1 was measured on Haiku 5.5 with the targeted cases, then with ten repeats of the cases that failed. The model
cited well: 27 of the 30 answers that used tools carried citations, and the sources made sense (`skill:angular` for
the years of Angular, `workflow` for the working method, nothing for "not in the CV"). The answers got worse in ways
the 180 baseline answers without citations never showed:

| Visible to the visitor                                            | Without citations (360 answers) | Citations (50) | Citations and a rule against it (60) |
| ----------------------------------------------------------------- | ------------------------------- | -------------- | ------------------------------------ |
| a CV line pasted without its subject, often in parentheses        | 0                               | 6              | 2                                    |
| a month as the data stores it ("2009-10")                         | 0                               | 3 of 10 asked  | 1                                    |
| the record's JSON                                                 | 0                               | 1              | 1                                    |
| the confidentiality line refusing the delivery it went on to tell | 0                               | 2 of 15 asked  | 0 (prompt fix: "feature-flag names") |

With citations on, the model shows its source by quoting it, and a prompt rule that says to write every sentence
itself only reduces it. One answer in sixty showing JSON is not acceptable on a portfolio, so the packaging was removed.
What this step left in place: the graders fail on each of those four forms in every case (the baseline still passes
180 of 180 with them), and the prompt keeps feature-flag **names** confidential, not the fact that work shipped behind
a flag.
