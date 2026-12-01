# 0016. Source chips come from the records a turn returned and its answer names

- Status: Accepted (2026-11-29; amended before acceptance: the chips are not signed, see Decision), amended
  2026-12-01 (see [Amendment](#amendment-2026-12-01-the-preview-pass))
- Date: 2026-11-29
- Relates to: [0012](0012-signed-tools-per-turn.md) (the tools are signed; the chips are not)
- Replaces: [0015](0015-source-chips-from-native-citations.md) (rejected before it shipped)

## Context

Each chat answer should end with chips that link to the part of the page it came from: "JWP Connatix · Senior
Frontend Engineer (Angular, React)" linking to `#experience-jwp-connatix`. A chip claims that the answer rests on that
record, so it must name a record the answer is about, built by the server, and a visitor must not be able to add one.

[ADR 0015](0015-source-chips-from-native-citations.md) took the records from the API's citations. The model cited
well, but it started to quote what it cited: CV lines without a subject, months as `2009-10`, and once the record's
JSON, in answers that had none of these before. A prompt rule reduced it and did not stop it.

The signed answer already names the tools it was written from (ADR 0012). A tool alone cannot be a chip:
`list_experiences` and `list_skills` return everything, so chips for all of their records would list roles and skills
the answer never mentions.

## Decision

- **The model does not change.** Tool results stay JSON text, the prompt says nothing about chips, and the evaluations
  keep measuring the answers as they are.
- **A chip is a record that this turn's tools returned and that the answer names**, decided on the server after the
  answer is complete, from the text the visitor reads (after `withoutSourcesTags`) and the successful tool results of
  the turn. A pure, tested function in `@mirelnan/ai`:
  - a **role** (`experience:<slug>`), returned by `list_experiences`, `get_experience` or a `search_cv` hit, when the
    answer contains its company's short name as a whole word, with its case ("Ringier" for "Ringier AG",
    "CN Group" for "CN Group CZ s.r.o. (now Ciklum)");
  - a **skill** (`skill:<slug>`), returned by `list_skills` or a `search_cv` skill hit, when the answer contains its
    name as a whole word: a one-word name with its case ("Go" is not "go"), a name of several words in any case
    ("spec-driven development");
  - a **case study** (`case-study:<slug>`), when `get_case_study` returned it (it was read in full to answer), or when
    `list_case_studies` returned it and the answer contains its title;
  - the **working method** (`workflow`), when `get_workflow` returned steps.
  - `get_profile` gives no chip: the page has no profile section to link to.
- **Order and number:** in the order the answer first names them (a read record, with no name in the text, after the
  named ones), each once, at most four. Every company has one role in the data today, so its name is enough; a second role at the same
  company needs its own rule (the role's title in the answer) when it arrives.
- **Resolved on the server, sent next to the answer, not signed.** Labels and links are built by the server from the
  repositories, never by the model: a role is "Company · Role" → `/#experience-<slug>`, a skill its name →
  `/?skill=<slug>#skills`, a case study its title → `/#case-study-<slug>`, the method "How Mirel works" →
  `/#how-i-work`. The response is `{ answer, sources }`: the signed turn of ADR 0010 and, beside it, the links. The
  first draft signed the ids with the answer, next to `tools`; that protects nothing here. A signature lets the server
  trust what the browser sends **back**, and `tools` is signed because the next turn shows it to the model (ADR 0012).
  The chips never go back: the browser keeps them for display only, and a visitor who edits them changes only their
  own screen, as editing the page would. Left out of the signature, they need no new signed field, so no open
  conversation is dropped. The browser still checks each link's shape (a label, and a place on the home page: a
  fragment, with a skill selection at most) and leaves out one that does not fit. It renders them under the answer
  as a list named "Sources", as in the design, with links in the same tab. Following one closes the panel and
  moves focus to the place it leads to.
- **Chips are a convenience.** When the names cannot be loaded, the answer goes out without chips and the failure goes
  to error monitoring. An answer written without tools loads nothing. The server log line of each turn gains the ids
  (`sources`), never their labels.
- **The record is the role, not the phase, for now.** A chip per phase needs the phase named in the answer and its own
  anchor on the page; it is a later change.

## Alternatives considered

- **The API's citations** ([0015](0015-source-chips-from-native-citations.md)). Precise, but the model quotes what it
  cites; rejected by measurement.
- **Every record the tools returned.** No matching at all, but `list_*` would put every role and skill under a question
  about one.
- **The model names its sources**, in the text or in a final tool call. In the text it reached the visitor once
  already; a tool call adds a round trip and depends on the model remembering it.

## Consequences

- (+) The answers stay exactly as the 180-case baseline measured them; nothing about chips can reach the text.
- (+) Deterministic: the same answer and tool results always give the same chips, tested without a model.
- (+) A chip always points at a record returned in the same turn, with a label and link from the server.
- (−) A name is weaker evidence than a citation: an answer that mentions a company in passing ("not at Sware") gets
  its chip. The chip is still about a record the answer talks about.
- (−) A record the answer uses without naming it gets no chip, unless it was read in full (`get_case_study`,
  `get_workflow`).
- (+) The signed fields do not change, so no open conversation is dropped.
- (−) Each answer written with tools reads three lists from the database to match and label its chips.

## Amendment (2026-12-01): the preview pass

The decision stands: a chip is still a record the turn returned and the answer names. The manual pass on a preview
(`docs/chat-preview-test.md`) found two places where the matching was narrower than that rule:

- **A company is matched in any case.** The data names one company "INCOROM"; an answer wrote "Incorom", and its role
  lost its chip. "With its case" was meant for skills ("Go" is not "go"); a company's short name is not an ordinary
  word. Only "Freelance" is one, and an answer saying "freelance" is about that role anyway.
- **A role read in full returns its skills.** `get_experience` gives the role's skills as slugs, so they count as
  returned, like `list_skills`: an answer about Sware that names NgRx and NGXS gets their chips, after the role's.
  The cap of four still applies.

Both are tested with the answers from the pass, word for word. A role named only as a reference point ("Before JWP
Connatix, …") still gets its chip: telling a reference from a subject would need the sentence parsed. It is recorded
in the test as a known limit.
