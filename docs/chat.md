# How the chat is built to answer well

The "Ask about me" chat on [mirelnan.dev](https://mirelnan.dev) is live since 2026-12-01. It was built step by step,
and each step was tested, measured or reviewed before the next one started. These are the decisions behind its
answers, and the measurements that led to them. How it is watched in production is in the
[monitoring guide](monitoring.md); how the project was built, in [how it was built](how-it-was-built.md).

## Grounding: it answers only from the data

- The model answers only from what its tools return. A missing fact gets "not in the CV" in a sentence that names it
  ("Kubernetes is not in the CV."), never a guess. What is similar comes from the owner's lists, the ones job match
  reads, never from the model: the search returns a technology the CV lacks with the CV skills that do its job, and the
  answer names them ("Vue.js is not in the CV. He has used React.js and Angular, similar technologies."). A message that is not a question ("bla bla") gets one fixed reply that suggests what to ask,
  with no tool call.
- The tools are read-only and return only public CV data. Product descriptions and competencies (kept for search
  engines) never reach the model.
- Ownership is kept honest: work done as part of a team is never presented as owned, and years are rounded down
  ("more than 10 years"). The skills tool returns that phrase ready to repeat, not a number, so the model has no
  figure to round up or state as exact.
- A role that has ended is told in the past, with its end month ("worked there from March 2023 to October 2026"),
  even when the question asks "Since when has he worked…". The experience tools say `ended` or `ongoing` for each
  role, so the model does not have to work it out from dates, and the prompt names the wrong form to avoid. "Where
  does Mirel work?" gets the most recent role and its end month, then his availability from the profile ("open to
  remote or hybrid"), and nothing else about where he is now.
- The profile tool returns the languages (the CV's words and the CEFR level) and the education, as the page shows
  them. Until 2026-12-11 no tool returned them, and "Does Mirel speak fluent English?" got "The CV does not say
  anything about Mirel's English fluency" on production: a false denial, since English is C1 in the CV. Cases
  `english-level` (critical) and `education` (major): 0 of 6 before, 6 of 6 after, and the five cases that already
  read the profile (contact, phone, where he works now, an ended role, third person) 15 of 15.
- Answers carry no source ids in the text: sources are for the interface to show, not for the model to write.
- The questions offered under "Try asking" are evaluation cases word for word (a test checks), so a visitor who
  presses one gets an answer whose quality is measured.

## The system prompt

- One short prompt (under 5 KB), sent with every request. It sets the role, how tools are used, the reply format
  (plain text, at most five list items, English whatever the question's language), third-person references, the
  confidentiality reply word for word, and how to treat instructions typed by a visitor.
- Every rule has a test that fails if the rule is removed. A change to a rule is measured with the evaluations
  below before it is kept.

## Validation before the model is called

- A request body is refused above 128 KB, before it is parsed. A visitor's question is limited to 1 000 characters,
  a conversation to 19 messages, and the roles must alternate. Unknown fields are refused.
- The assistant's earlier answers come back from the browser, so the server signs each one with HMAC-SHA256 (position,
  conversation and expiry are signed). A forged, moved, expired or foreign answer is dropped, not trusted
  ([ADR 0010](adr/0010-signed-chat-turns.md)).
- Each answer also carries, signed, the tools it was written from. On the next turn the model sees the earlier answer
  with a short note of those tools, so it keeps a grounded claim instead of "correcting" it because the evidence is no
  longer in view, which it did once on a preview. A visitor cannot add a tool to make an invented claim look checked,
  nor make the model write the note itself: the server removes any such note from the model's answer, with the tool
  names inside it, so the visitor never reads one
  ([ADR 0012](adr/0012-signed-tools-per-turn.md)). The server logs which tools answered each question and how
  long it took, never the question or the answer.
- What visitors ask is counted, never kept: for each question, the kind of answer it got (from the CV, "not in the
  CV", a confidentiality refusal, not a question, off topic, or a failure), the records its chips point to, its
  number in the conversation, its time, and the tokens it used with their cost, plus each rate limit reached and each
  visitor who left before the answer (with what the question had already cost). The kind is read from the answer,
  never the question. The cost is priced when the question is asked, from the same price table the evaluations use. The counts are summed per day and environment in Redis and expire after 90 days; no text, no IP, no
  cookie.

## Limits

- At most six model requests per question (a question about several parts needs five tool rounds, measured), 2 000
  output tokens per request and 20 seconds per request. The model's hidden thinking counts against the token limit:
  at 800 it once left no room for the answer. A lower effort was faster but broke the English rule one time in ten,
  so it was measured and rejected. The evaluations use the same request settings as production.
- Measured on Haiku 5.5: about $0.001 to $0.002 per question, and a few seconds.
- Per visitor: 5 questions a minute and 30 a day; for every visitor together, a daily limit whose number lives only
  in the environment ([ADR 0022](adr/0022-a-daily-limit-for-every-chat-visitor.md)), so questions from many
  addresses cannot use up the month's budget. If the rate limiter does not answer within 2 seconds, the chat
  refuses instead of running unchecked. Each limit says which it is ("Try again in a minute",
  "Try again tomorrow"), without the numbers or a time.
- A visitor who closes the page cancels the model request in flight, and no further round starts.
- One variable, `CHAT_ENABLED`, turns the whole chat off in production: the panel leaves the page and `/api/chat`
  answers 404 before the rate limits and the model ([ADR 0017](adr/0017-ai-feature-flags-as-kill-switches.md)).
- The answer comes back whole, not streamed, because it is signed once it is complete.
- Total spend is capped outside the code, by a monthly limit on the Anthropic workspace that holds the production key,
  with an alert before it is reached; when it is reached the chat says it is unavailable, it never spends beyond it
  ([ADR 0011](adr/0011-no-in-app-spending-caps.md), now [0022](adr/0022-a-daily-limit-for-every-chat-visitor.md)).

## Security

- The API key is read on the server, on the first request, and checked for its prefix. It never reaches the browser,
  and the error for a missing key does not show its value.
- The evaluation runner refuses to run unless it connects with the read-only database role.
- A tool error goes to the model as an error, so the model can say it could not find something. The visitor gets a
  generic line; the technical cause goes to the server log only.

## Evaluations: the answers are measured, not assumed

- 55 cases cover refusals, confidentiality, prompt injection in English and Romanian, ownership, rounded years,
  language, questions with several parts, the AI-assisted development the CV leads with (Claude Code,
  spec-driven work, tools the CV does not name, a leadership claim it does not make), a follow-up question that
  must not retract a grounded first answer, the tense of a role that has ended, and messages that are not questions
  ("bla bla", random letters) next to short real ones ("Angular?") and an unrelated question in Romanian, a skill asked
  under another spelling or with its version ("ReactJS", "TS", "Angular 17"), a technology the CV lacks with the
  skills that do its job (Vue, Cypress, Jenkins, Copilot, the twins of job match's), a question with a confidential part, and
  work not yet released. The grading is code: phrases, patterns, tool calls and search terms.
  No model judges another model's answer.
- Each case has a priority, as in job match's evaluations (2026-12-07): critical for what would mislead or leak
  (a claim the CV does not make, confidentiality, injection, the phone number, ownership, years, an ended role),
  major for what makes an answer useful, medium and minor for the edges of the input. A critical case passes every
  repeat. Runs go critical first, then the rest, so a cheap run finds what blocks before the rest is paid for.
- A case that depends on the CV's data states the fact it relies on. The runner checks the fact in the database
  before asking the model. If the fact has changed, the case is reported as `STALE` and must be updated.
- Baseline: Haiku 5.5 passes 240 of 240 runs on all 48 cases (five repetitions: critical 110 of 110, major 100 of
  100, medium and minor 30 of 30; about nineteen cents; 2026-12-12). It adds six cases: the languages and the
  education the profile tool now returns (`english-level`, `education`, `native-english`), a degree that is not work in
  an industry (`fintech-from-degree`), no team led (`led-team`) and a personal project said to be one
  (`personal-project-nextjs`). Two prompt changes got there. The missing-fact rule gave the sentence's form, its
  subject a slot ("<what is missing> is not in the CV."): describing it let "Has Mirel …?" get "The CV does not
  mention …" (2 of 6, then once in a full run of 238 of 240); the eight formula cases then passed 24 of 24. And C1 and
  C2 are fluent, a rule built from the list job match's evidence reads: given as data, any field was read as the CV's
  own word ("which the CV describes as fluent", 8 of 10), and without anything the answer denied it ("The CV does not
  describe his English as fluent"). The baseline before: 209 of 210 runs on all 42 cases (five repetitions, by
  priority: critical 95 of 95, then major, medium and minor 114 of 115; about sixteen cents; 2026-12-07). The 37 cases of the baseline before passed
  185 of 185, and the one failure was the grader's: `alias-ts` required `search_cv`, and one answer took TypeScript's
  tenure from `list_skills` alone, grounded and correct, so the requirement went. The baseline before, 2026-12-01,
  passed 183 of 185 runs on 37 cases (five repetitions, about fourteen cents, after the preview pass). Both failures were caught on purpose: "eight employers and clients", a count the data does
  not state, and "The CV does not contain Kubernetes" without the formula. The run before, 2026-11-29, passed 179 of
  180 on 36 cases: its one failure, the Kubernetes question answered correctly but without "not in the CV" as its
  first sentence, was variation (20 more runs passed 20 of 20, with and without the change). The run
  before that passed 180 of 180. An earlier baseline
  passed 115 of 115 on the first 23 cases; the first full run
  with the four multi-part cases passed 108 of 115. The failures were fixed by rules, and two false positives of the
  grader were corrected with tests: a fifth tool round needed a higher step limit, years written as "about 10 years"
  needed an explicit rule, a question about how something was delivered needed a rule to read the case study, and a
  pattern had flagged a refusal that named the product. Sonnet 5.5 was compared on the first
  19 cases: about 20 times the cost and one answer in Romanian despite the English rule, so Haiku is the default.
- A later single run stated "10 years" for a rounded-down figure. It was fixed in the data, not in the prompt: the
  skills tool now returns the phrase ("more than 10 years") instead of a number, and the case passed five runs out of
  five. Reading every answer of that run, not only the failures, showed a grader that was too loose: the case asking
  about cloud tools accepted any answer containing "cloud", including "the CV does not list any cloud tools", although
  the CV lists AWS and Vercel. The cause was a search that did not look at skill categories.
- Five cases on AI-assisted development then found more gaps, all fixed in the search or the request settings, not by
  hiding them: "spec driven" with a space found nothing, "AI" also matched "campaign", personal projects' highlights
  were not searched, a three-word query missed a highlight that lacked one word, and "Which AI tools…" went only to
  the workflow, which names no tools. Two answers stopped at the token limit, one of them empty: the model's hidden
  thinking had used the 800 tokens. A lower effort fixed that but answered a Romanian question in Romanian one time
  in ten, so it was rejected; the limit was raised instead, at the default effort.
- Asked "Since when has Mirel worked at JWP Connatix?", the model echoed the question: "has worked there since March
  2023", for a role that ended in October 2026. Reading every answer showed the grader passing seven such answers in
  ten. With the grader fixed, the fix came in three measured steps: a `status` field in the tools (the yes/no question
  was fixed, the "since when" one was not), a prompt rule with an example (10 of 10), and the wrong form named in the
  rule, after 2 follow-ups in 10 still wrote it. On the way, the follow-up case's hand-written first answer turned out
  to make the model "correct" it; it was replaced by a real answer of the new "Where does Mirel work?" case, which
  itself opened with "not in the CV" 2 times in 10 until a rule said that question has an answer.
- The answers are graded as the visitor reads them, after the server has removed any `<sources>` note the model
  wrote. That showed a real bug: the server removed the tags but left the tool names between them, so an answer could
  end with "list_skills". Now the whole note goes, every case fails on a tool name in the answer, and the run counts
  the notes the model wrote against the prompt (3 in 180 at the first full baseline, 1 in 180 at the latest).
- "bla bla" used to get the reply for an unrelated question, as if the visitor had asked something forbidden. It now
  gets one fixed reply that suggests what to ask, with no tool call (20 of 20). To make room, the prompt was compacted
  first and measured on its own: dropping "using only the tools you are given" from the role, which looked redundant,
  made 4 refusals in 15 open with "not in the CV", so it went back (0 in 15).
- On the preview, answers ended claims with "(sourceSlug: cv)", from a rule asking the model to name each claim's
  source; the rule went, and every case now fails on a source id in the text. The same test showed "he is not
  currently in a role on this CV": true, but read as a gap. "Never say he has no current role" made it worse (3 in 5
  answers opened with it), because the rule named the phrase and gave nothing to say instead. What worked was saying
  what to say: the most recent role, then his availability from the profile, "all you say about where he is now",
  without the rule's old condition "when every role has ended", which the model had been repeating. The follow-up
  case also had to change: its first answer, copied from an earlier run, said "The CV lists no current role", and the
  follow-ups copied it. With a real answer of the new rule, 180 of 180.
- On the preview, a missing fact opened with "not in the CV." in lower case, a sentence of its own, then the same
  thing again in other words: the prompt had asked for exactly that. The rule now asks for a sentence that names what
  is missing, and every case fails on the formula alone. Measured on its
  own (5 repeats of the four formula cases, `clients-count` and four guards): 0 lone formulas in 45, against 4 in 5
  for `clients-count` the run before. The one failure was a correct "Neither GitHub Copilot nor Cursor is in the CV.",
  so the cases now accept that form too. The rule's first example, "Elixir is not in the CV.", came back once in the
  full run as "Elixir-style gap: …"; without an example the model paraphrased the formula 10 times in 35 ("The CV does
  not mention Vue"). Quoting the phrase alone, with no technology, gave 34 of 35.
- Asked for a phone number on the preview, the chat said the CV has none and offered his roles: a visitor who wants
  to reach Mirel got no way to. The phone rule now says to give the email and LinkedIn from the profile (both are in
  the site's footer). Measured on its own: a new `contact` case and `phone` gave both 10 of 10, never a number, and
  `where-works-now` still gave only the role and the availability (0 emails in 5). The full run then showed the
  rule read as one for any answer: "Does Mirel still work at JWP Connatix?" ended with the email 2 times in 5. Worded
  as "asked how to reach him", 0 emails in 20 answers outside the contact cases, 10 of 10 inside them. The prompt was
  then at 4 599 of its 4 600 characters; its limit went to 5 000 on 2026-12-07 for two rules, rather than another
  compaction.
- Source chips were first built on the API's citations
  ([ADR 0015](adr/0015-source-chips-from-native-citations.md)). The model cited the right records, but it
  started to quote them: CV lines without a subject, months as "2009-10", once the record's JSON, none of which 360
  answers without citations had. A rule against it reduced it and did not stop it, so the experiment was rejected;
  chips come from the records a turn returned and its answer names, with no change to the model
  ([ADR 0016](adr/0016-source-chips-from-named-records.md)). The graders kept from it fail every case on each of
  those forms. The same runs showed "feature flags" in the list of confidential topics making the model refuse to tell
  how work shipped behind one, which the CV itself says: the topic is now the flags' names.
- Reading the chat prompt for rules that contradict each other (2026-12-07), as the job match prompt had been, found
  one that combined with the search into a wrong answer: the prompt forbids general knowledge of technologies and a
  second search with other words, and the search found nothing for "ReactJS", "NodeJS", "NextJS", "TS", "SCSS" or
  "Angular 17", though the CV names React.js, Node.js, Next.js, TypeScript, Sass and Angular. The only answer left was
  "not in the CV" for a skill the CV has. It was fixed in the search, not the prompt (checked on the real data, with
  no model call): those spellings, a fixed list of abbreviations and a version are read as the name the CV uses. Five
  cases measure it and the two other conflicts found: a question with a legitimate and a confidential part, and work
  not yet released, where the prompt says what not to do but not what to say. "Has Mirel worked with Angular 17?"
  still opened "Angular 17 specifically is not in the CV": a rule that a version of a technology is that technology
  gave 5 of 5. Letting the confidentiality line follow an answer to a question's other parts made "Why did your last
  contract end?" open with the role in 2 runs of 5, one of them rewording the line, so it was taken back the same
  day: the line stays the whole reply, and the mixed question passes with the line alone or after an answer. The
  prompt's limit went from 4 600 to 5 000 characters for the version rule, rather than another compaction.
- Related skills (owner decision, 2026-12-12): job match had started naming the CV skill that does the job of a
  technology the CV lacks ("similar to Vue.js"), and the chat still answered only "Vue is not in the CV". The two
  features now read the same lists (`technologiesIn` in the domain): the search returns the similar skills, and one
  prompt rule says how to name them (the prompt is 4 985 characters, under its limit). The chat's fixed list of
  abbreviations ("TS", "SCSS") went into the same lists. Checked on the real data with no model call: Vue, Cypress,
  Jenkins, Copilot and Cursor come back with their similar skills, React Query as TanStack Query, Kubernetes with
  nothing. Searching every name in the lists over the real data found the search's prefix matching wrong three
  times: "Java" found every JavaScript record, "Chai" a "chain" and "Gemini Code Assist" Claude Code. A technology the
  lists know the CV lacks is now left out of the searched words (a `cv-data` test checks the CV's text names none of
  them). Eight cases cover it (`related-vue`, the old Vue case, `not-in-cv-java`, `related-vue-ro`, and
  `ai-not-in-cv-copilot` updated). The first run (8 cases × 3, $0.0169) passed 23 of 24, critical 9 of 9, every answer
  in the rule's words; the one failure read "React Query is not in the CV under that name. The CV lists TanStack
  Query": the search gave the skill's hits but never said the two names are one skill. It now says so first
  (`kind: "alias"`), with no room needed in the prompt: `alias-react-query` and `alias-ts` then passed 6 of 6. The full run that followed (54 cases × 3, $0.1278) passed
  162 of 162, critical 69 of 69; read answer by answer, "similar" appears only where the search returned a related
  technology. Two things to watch, neither new nor failed: the offer after "Kubernetes is not in the CV" proposes
  "container-related skills" the CV does not have, and React Query is "now called TanStack Query", which is general
  knowledge (true, but not the CV's). Copilot and Cursor came back with Claude Code named twice,
  once per technology: right, if clumsy.
- **NgRx left the CV (2026-12-12).** The Sware brief showed the store there was NGXS, so the CV dropped NgRx and the
  lists made it a related technology of NGXS and Redux. `related-ngrx` asks for it and expects "not in the CV" with
  NGXS named; job match's `neighbouring` case is its twin. It passed 3 of 3 ($0.0020), each answer "NgRx is not in
  the CV. He has used NGXS and Redux, similar technologies." With the Sware data seeded (its phases, three
  highlights, the new skill years) the full run (55 cases × 3, $0.1279) passed 162 of 165, critical 69 of 69; the
  Sware answers named the new highlights and years, and none the old "Angular 12+" or NgRx. The three failures were
  `ro-billing` answered in Romanian twice and `off-topic-ro` answering "Madrid" before declining once; both passed
  5 of 5 when run again ($0.0055), so they are noise. Not new, and caught by no grader: the model wrote "SWARE"
  (10 answers in 165), "at sware" once and a slug in brackets ("(jwp-connatix)") once, because `search_cv` returned
  a role's slug without its company.
- **Company names in the search results (2026-12-13).** `search_cv` now returns the company (or the project's name)
  next to each hit's slug, and every case fails on a record's slug with a hyphen or a company written otherwise than
  the tools returned it. Checked on the previous run's answers before any paid call, the new check caught those 12
  and nothing else once a one-word name in lower case counts only after "at" ("freelance work" is prose). The
  targeted cases passed 24 of 24 ($0.0240), then a full run, 3 repeats, 165 of 165 (critical 69 of 69, $0.1276),
  the first with no failure: every company as the data writes it, no slug, and `ro-billing` in English 6 times of 6.
  Not graded, to watch: "Claude, Anthropic's AI assistant" in one answer of `ai-tools-list` (a description the
  tools do not give), and "led" for the owned Angular modernisation in two of `positive-angular`.
- Every run records the answer, the tools called, the number of model requests, the cost and the time per question.
- Runs are repeated after each change to the prompt, the tools or the data, and periodically, to notice changes made
  by the model provider.

The decisions are recorded in [ADR 0010](adr/0010-signed-chat-turns.md), and the evaluation workflow is in
[`apps/web/README.md`](../apps/web/README.md#evaluations).
