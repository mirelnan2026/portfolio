# 0020. Feature slices and one-way dependencies in the web app

- Status: Accepted
- Date: 2026-12-07
- Extends: [0002](0002-layered-architecture.md), [0019](0019-application-patterns-for-the-ai-features.md)

## Context

`apps/web/src` has five folders: `app/` (routes), `features/` (chat, job match, portfolio), `components/` (shared UI),
`server/` (server-side code) and `lib/` (code that runs in the browser and on the server). Only part of the rule
between them was written down ("layout components never import from `features/`"), and nothing checked it. While
job match was built, three things drifted:

- **`server/` held feature code and depended on features.** `chat-stats.ts` and `job-match-stats.ts` imported their
  types from the features' handlers, and `chat-turn-signature.ts`, used only by the chat, sat next to the
  infrastructure. Dependencies ran both ways (`features` → `server` → `features`), so it was unclear where a new
  feature's server code belongs.
- **A feature imported another.** Job match took the model price table from `features/chat/pricing.ts` in five files,
  although the price table belongs to no feature.
- **The browser–server contract had no home.** The chat's response types lived in its browser client, which the
  handler imported; job match's lived in its handler.

A third AI feature, or a second page, would copy whichever of these it found first.

## Decision

**Feature slices, with dependencies in one direction:**

```
app/  →  features/<x>/  →  components/ · server/ · lib/  →  packages
```

- **A feature owns all of its code**, its server code included: its contract, handler, counters and, for the chat,
  its signature. It can be read, and deleted, from one folder.
- **A feature never imports another.** What two features need moves down into a shared folder (the price table
  went to `server/model-pricing.ts`); what a page combines from two features, `app/` passes through a slot (the
  hero gets the chat's button this way).
- **Shared folders never import a feature.** `components/` and `lib/` from now on; `server/` once the chat's
  `chat-stats.ts` and `chat-turn-signature.ts` move into `features/chat/` (the chat's first refactor), so that pull
  request changes one thing.
- **`server/` is shared server infrastructure** (environment, composition root, Upstash, rate limits, error
  reporting, the counters' store, the body reader, timeouts, the model price table); **`lib/` is code that runs on
  both sides** (site origin, fonts, security headers, HTTP responses).
- **Each AI feature has a `contract.ts`**: everything that leaves its pipeline (the response, the error body, the
  failures by name, the analysis or turn as counted), so its handler, its page and its counters never import each
  other.
- **Shared only at the second or third real use**, as components already are (owner rule, 2026-12-04): nothing is
  moved down "for later".

**The same rule in `packages/ai`.** Its folders mixed two axes: `chat/` and `job-match/` by capability, `prompts/`
and `tools/` by kind, and `prompts/match-prompt.ts` imported from `job-match/` while `job-match/evidence.ts` imported
from `tools/`. It now has one folder per capability (`chat/`, `job-match/`, `cv-tools/`), each holding its prompts,
because a prompt changes with its schema and its checks; `shared/` holds what two use (the tenure phrase). No
`prompts/` folder: the prompts are the `*prompt.ts` files, and their length is tested per prompt anyway.

**Checked by ESLint, not by review.** `sliceBoundaries` (`@mirelnan/eslint-config/slice-boundaries`, shared at its
second use) builds one `@typescript-eslint/no-restricted-imports` block per slice folder, read when ESLint starts (a
new feature or capability is covered the day its folder exists), forbidding the other slices by alias and by
relative path, type imports and re-exports included, and one block forbidding any slice in the shared folders
(`components/` and `lib/` in the web app, `shared/` in `ai`). A rule of its own, so it never replaces the core rule
that keeps the database drivers out. `no-restricted-imports` does not see a dynamic `import()`, so each block also
refuses it through `no-restricted-syntax` with the same paths. `apps/web/eslint.boundaries.test.ts` and
`packages/ai/src/slice-boundaries.test.ts` run each real config on probe imports, allowed and forbidden.

**Not adopted:** a boundaries plugin (another dependency, for a rule twenty lines of config express);
`import/no-restricted-paths` (it did not resolve this repository's imports, so it reported nothing); folders by
layer inside a feature (`services/`, `repositories/`), barrel files, base classes, a generic handler or a
dependency-injection container (ceremony for three features: dependencies are passed as a `deps` object); a
generator for new features (two documented recipes and the lint rule are enough).

## Alternatives considered

- **Keep the rule written only.** It was written for layout components, and the drift above happened anyway.
- **Folders by kind** (`handlers/`, `clients/`, `components/` at the top): a feature's code spread over five
  folders, and nothing says which pieces belong together.
- **A package per feature** (`packages/chat`, `packages/job-match`): real boundaries, but a package, a README, a
  commitlint scope and a lefthook job each, for code that only this app uses.

## Consequences

- \+ One answer to "where does this go": in the feature, unless a second feature needs it.
- \+ The rule fails `pnpm lint` (and the commit hook) the moment an import crosses it, with the fix in its message.
- \+ A feature's contract is one file, read by the page and the server alike.
- − A relative import is matched by its text: a feature's own subfolder named like another feature would be flagged,
  so feature names are not reused as subfolder names.
- − Until the chat's first refactor, `server/` still imports two chat types; the rule for `server/` is added there.
