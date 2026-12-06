# @mirelnan/ai

The AI use cases of the portfolio: what the "Ask about me" chat accepts and sends to Claude, the system prompt that
sets its rules, and the Claude tools shared by the chat and the MCP server. It reads data only through the repository
ports of `@mirelnan/domain` and never touches the database, a framework or a secret: the Anthropic client and its API
key are created by each app's composition root.

```
src/
├─ chat/     the chat's input: limits and the conversation schema
├─ job-match/ job match's structured outputs: the extract and match schemas, their limits, repeats merged
├─ prompts/  the system prompt: the rules the model follows on every request
└─ tools/    the read-only CV tools shared by the chat and the MCP server, and their definitions for the API
```

## Public API

| Export                                                                                                                               | What                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `chatLimits`                                                                                                                         | caps on a conversation: message count (odd, so it ends with a question) and message length                                                                                                                                                                                                                                            |
| `chatConversationSchema`                                                                                                             | zod schema for the conversation a visitor sends (untrusted input, validated at the route)                                                                                                                                                                                                                                             |
| `withSourcesNote`                                                                                                                    | an earlier answer as the model sees it: the text, then `<sources>…</sources>` with the tools it came from (ADR 0012)                                                                                                                                                                                                                  |
| `withoutSourcesTags`                                                                                                                 | removes any `<sources>` note (with the tool names inside) or lone tag from the model's answer before it is signed, so only the server writes the note                                                                                                                                                                                 |
| `answerSources(answer, outputs, catalog)`                                                                                            | the source chips of an answer (ADR 0016): records this turn's tools returned and the answer names (a role by its company's short name in any case, a skill by its name, one word with its case; `get_experience` returns the role's skills too), then a case study or the working method read in full; each once, at most four        |
| `SourceCatalog`, `ToolOutput`                                                                                                        | the names chips are matched on, from the repositories, and one successful tool call of the turn                                                                                                                                                                                                                                       |
| `ChatConversation`                                                                                                                   | its type; each `ChatMessage` is assignable to the SDK's `MessageParam`                                                                                                                                                                                                                                                                |
| `jobMatchLimits`                                                                                                                     | what the two job match calls may return (ADR 0018): at most 40 requirements of 160 characters, a duration up to 600 months, 5 evidence ids and a 240-character note per match                                                                                                                                                         |
| `extractResultSchema`                                                                                                                | zod schema of the extract call's structured output: `isJobDescription` and the requirements (`text`, `kind`, `importance`, `minMonths`, `checkable`)                                                                                                                                                                                  |
| `matchResultSchema`                                                                                                                  | zod schema of the match call's structured output: per requirement id, the match, the evidence ids and a note; no summary, no score                                                                                                                                                                                                    |
| `requirementKinds`, `requirementImportances`, `matchLevels`                                                                          | the fixed lists the schemas and the counters share                                                                                                                                                                                                                                                                                    |
| `mergeRequirements(requirements)`                                                                                                    | merges repeats (same text once case and spacing are ignored): the first keeps its place, `required` wins, the larger duration wins                                                                                                                                                                                                    |
| `ExtractResult`, `ExtractedRequirement`, `MatchResult`, `RequirementMatch`, `RequirementKind`, `RequirementImportance`, `MatchLevel` | their types                                                                                                                                                                                                                                                                                                                           |
| `buildEvidence(data, currentMonth)`                                                                                                  | the evidence list job match's second call reads: ids built by code (`career`, `skill:<slug>`, `highlight:<experience>:<position>`, `project-highlight:<project>:<position>`, `case-study:<slug>`, `language:<code>`, `education:<slug>`), one line each, plus the skills' and the career's months for the years check; never products |
| `careerEvidenceId`, `EvidenceData`, `EvidenceItem`, `EvidenceList`                                                                   | the career record's id, the records it reads, one item, and the whole list                                                                                                                                                                                                                                                            |
| `withRequirementIds(requirements)`                                                                                                   | gives the checkable requirements the ids the match call answers with (`r1`, `r2`, … in the description's order)                                                                                                                                                                                                                       |
| `checkMatch(sent, evidence, result)`                                                                                                 | checks the match call's result against what was sent: every requirement answered once and no other, known evidence ids only (a repeat kept once), Strong and Partial with evidence, Missing without; then the years check. A failure is `{ ok: false, failure }`, never a corrected result                                            |
| `CheckedMatch`, `MatchCheck`, `MatchCheckFailure`, `SentRequirement`, `YearsCheck`                                                   | their types; `YearsCheck` is the months asked and the most a cited skill (or the career) shows, `null` with highlights only                                                                                                                                                                                                           |
| `buildSystemPrompt()`                                                                                                                | the system prompt: role, tool use, grounding, reply format, language, confidentiality and injection rules; the same text on every call                                                                                                                                                                                                |
| `runCvTool(name, input, repos, now)`                                                                                                 | runs one tool: validates the raw input, then reads; answers `{ ok, data }` or `{ ok: false, error }`, never throws                                                                                                                                                                                                                    |
| `cvToolNames`                                                                                                                        | the eight tools: `get_profile`, `list_experiences`, `get_experience`, `search_cv`, `list_skills`, `list_case_studies`, `get_case_study`, `get_workflow`                                                                                                                                                                               |
| `cvToolDefinitions`                                                                                                                  | the same tools as the Claude API expects them: name, description the model reads, and a JSON Schema generated from the zod input schema                                                                                                                                                                                               |
| `ToolDefinition`                                                                                                                     | the type of one entry of `cvToolDefinitions`                                                                                                                                                                                                                                                                                          |
| `CvRepositories`                                                                                                                     | the ports the tools may read: profile, experiences, projects, skills, case studies, workflow (no `products`)                                                                                                                                                                                                                          |
| `ToolResult`                                                                                                                         | the answer of `runCvTool`: `ok` with the data, or `unknown_tool`, `invalid_input` or `not_found`                                                                                                                                                                                                                                      |

## Rules

- **The conversation is untrusted.** It comes from the browser, assistant turns included, so every message is
  length-capped, roles must alternate (user, assistant, …, user) and `system` is not a role a visitor can send:
  only the server writes system instructions.
- **Limits bound the cost.** The API is stateless, so the whole conversation is resent on every request; the
  caps bound the input tokens of one request. A conversation over the cap is rejected, not trimmed.
- **No I/O here.** Data comes through `Pick<Repositories, …>` (never `products`: product descriptions are site
  context only); no `@mirelnan/db`, `drizzle-orm`, `pg`, `@mirelnan/cv-data`, React or Next (an ESLint rule in
  `eslint.config.js`).
- **Tools are read-only and validate first.** Each tool's input is a strict zod object, checked before any
  repository is read. A tool name that is not in the registry is `unknown_tool`, including names such as
  `constructor` that exist on every object.
- **Tools return what the answer needs, nothing more.** Products are left out (site context only), and so are the
  competencies (kept for search engines, never shown). Experiences come without their highlights in the list and
  with them in `get_experience`. Search returns at most ten hits, and each hit keeps its `ownership` and its
  `sourceSlug`, so a contributed highlight is never presented as owned and every claim can be cited.
- **Search covers the whole CV a visitor can ask about.** `search_cv` looks at the roles' highlights and the skills of
  the roles and personal projects, by skill name and category ("cloud" finds AWS and Vercel); a project's highlights
  are owned. Hyphens and spaces are the same ("spec driven" finds "spec-driven"), each word matches at the start of a
  word ("AI" does not find "campaign"), generic words are dropped ("AI tools" searches "AI"), and from three words on
  one may be missing ("spec driven development"); hits that match more words come first. The trade-off of prefix
  matching: "React" also finds "reactive", and a category match ("testing") lists every skill in that category.
- **A role says whether it has ended.** `list_experiences` and `get_experience` give each role `status`: `"ended"`
  when its period has an end month, `"ongoing"` otherwise. With dates alone the model described an ended role in the
  present tense ("has been there since 2023"); the word, plus a prompt rule, keeps it in the past.
- **The current month is an argument.** `list_skills` needs it for ongoing periods; the package never reads the clock.
- **Tenure comes as a phrase, never as a number.** `list_skills` gives each skill `tenure`: "less than a year", "N
  years" for whole years, "more than N years" otherwise (the same rule as the page's `tenureLabel`). The prompt tells
  the model to use it word for word: with no bare number there is nothing to round up or state as exact.
- **Job match's outputs are checked twice.** Structured outputs fix the shape (closed objects, every field
  required, values from fixed lists), but the API cannot enforce lengths or counts: the SDK writes them into the
  schema's descriptions for the model and checks them when it parses. A result over a limit is an error, never a
  list cut short, and a schema-level test keeps every object closed and every field required.
- **Evidence says what the match rubric needs.** A skill's line gives its tenure as the chat's phrase and says when it
  was used only in personal projects; a highlight's line says owned or contributed. The career counts the roles only,
  each month once. A highlight's position is its index in the role, the same one the page links to.
- **The years check only lowers.** A Strong match on a requirement with `minMonths` stays Strong only when a cited
  skill was used at least that long (the one that shows the most, so one of an "or" list is enough), or, when no
  skill is cited, the career; otherwise it is Partial. It never raises Partial or Missing: the code applies the
  page's rule for years, it does not judge in the model's place.
- **The system prompt is the instruction channel.** It is the same text on every request and is never built from the
  visitor's text. Each rule in it has a test, so removing one fails the build. It stays under 4 600 characters, because
  it is paid for on every request (raised from 4 000 with the `<sources>` rule, then to 4 600 with the not-a-question
  rule after a measured compaction). A compaction is measured like any rule change: removing the role's "using only
  the tools you are given", which looked redundant, made 4 refusals in 15 open with "Not in the CV".
- **The definitions are generated, not written twice.** `cvToolDefinitions` reuses the schemas that validate the
  input, so the model is asked for exactly what `runCvTool` accepts.
