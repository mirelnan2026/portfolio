# @mirelnan/cv-data

The CV as typed data: the single source of truth for everything the site and the AI tools say about the
owner. The seed validates it against the `domain` schemas and loads it into Postgres; the app never reads
this package directly.

Every record points to a registered source (`sourceSlug`): the CV, an employment brief, a project brief or
the skills matrix ([ADR 0006](../../docs/adr/0006-content-sources-and-projects.md),
[ADR 0008](../../docs/adr/0008-skills-matrix-source.md)).

```
src/
├─ cv.ts               assembles everything, in display order
├─ profile.ts          name, headline, intro, summary, competencies (SEO only), contact
├─ experiences/        one file per role: phases, highlights, products, skills (generated)
├─ projects/           one file per released personal project: links, highlights, skills (from its brief)
├─ skills.ts           generated: every skill, most important first
├─ products.ts         public products, site context only
├─ workflow.ts         how the owner works with AI agents, three steps (employment brief)
├─ industries.ts, case-studies/, education.ts, languages.ts, sources.ts
└─ cv.test.ts          content tests
scripts/               generators and their runbook (scripts/README.md)
```

## How new content gets in

Every change takes the same path:

```
CV / skills matrix / public page  →  cv-data  →  tests  →  db:seed  →  next build  →  site
```

No migration is needed for new content; only a change to the shape of the data (a new column) needs one.

### A new skill

1. Add it to the CV's "Technical skills", in the right group, and to a role's "Technologies" line if it is
   among the most relevant ones there. Export the CV again without the phone number.
2. Add one row per role where it was used to the skills matrix; at a role with phases, set `phaseSlug` when
   it was used in only one phase. A skill used only in a personal project gets no matrix row: link it in the
   project's `skills` instead (step 2 of "A new project").
3. Add its name to `ranking` in `scripts/skills-config.ts`, where it belongs by importance, plus an alias if
   another spelling of it is used elsewhere.
4. Run the generator: `pnpm --filter @mirelnan/cv-data generate:skills` (see [scripts/README.md](scripts/README.md)).
   It stops, before writing anything, if one of the steps above is missing.
5. If the skill is in the related skills (`packages/domain/src/rules/related-skills.ts`: a technology the CV does not
   name, another name for a skill, or one with no equivalent), `cv.test.ts` fails until it is removed from there.

### Related skills

`packages/domain/src/rules/related-skills.ts` holds the owner's lists, which job match and the chat both read: a
technology the CV does not name and the skills that do the same job (Vue.js → React.js, Angular: Partial in job
match), another name for a skill (React Query → TanStack Query) and technologies with no equivalent (Docker). An entry
names only what the CV does not; it is matched whatever its case or spelling ("vue js"), as whole words. A name that
is also a common English word ("Less", "Flow", "SAFe") stays out. Adding an entry is the owner's decision, like a skill.

### A new experience

1. Add the role to the CV: title, company, type, period, bullets and a "Technologies" line. Export the CV again.
2. Create `src/experiences/<slug>.ts` by hand, following an existing role:
   - `slug`, `company`, `role`, `employmentType`, `workMode`, `location`, `period`;
   - `highlights`: the CV's bullets word for word, each with `ownership` (`owned` only when the source says
     so) and its `sourceSlug`;
   - `phases: []` and `products: []` when there are none;
   - `skills: []`: left empty for the generator, but the block must exist.
3. Import it in `src/cv.ts` and place it in `experiences`, newest first (a test checks the order, and the
   generator matches the CV's "Technologies" lines to the roles in that order).
4. Add the role's rows to the skills matrix, with its slug as `experienceSlug`, and run the generator.
5. Exactly four highlights are `featured` (one card each in Highlights), with ranks 1 to 4 that set the cards'
   order: to feature a new one, remove `featured` from another and keep the ranks 1 to 4. A project's highlight can
   be featured too. Add a project's new highlights at the end of its list: a highlight's position is its evidence id
   in job match (`project-highlight:<project>:<n>`), which the evaluation cases cite.

### A new project

Only a released project goes in (`releasedOn` is required), with public facts from its project brief.

1. Register the brief in `src/sources.ts` (`kind: "project-brief"`).
2. Create `src/projects/<slug>.ts` by hand, following `projects/portfolio.ts`: `period` (the time actually spent on
   it: it counts in the years per skill, [ADR 0009](../../docs/adr/0009-personal-projects-in-skill-years.md)),
   `releasedOn`, `offlineSince: null`, public links only, highlights and skills word for word from the brief, each
   with the brief's `sourceSlug`. Its new skills go into the CV and `ranking` as in "A new skill".
3. Import it in `src/cv.ts` and add it to `projects`. A case study about it uses
   `about: { kind: "project", projectSlug: "<slug>" }`.

### A new product

1. Find a public page that describes the product. Without one there is no source. Use descriptive facts
   only: no vendor figures, no logos, no internal names.
2. Add it to `src/products.ts`: `slug`, `name` (as the public page names it), `url`, `description`,
   `industrySlug`, `sourceUrl` and `retrievedOn` (the day the page was read). A new industry goes in
   `src/industries.ts`.
3. Link it from the experience: `products: [{ productSlug: "<slug>", phaseSlug: null }]`, or with the phase.

Products are shown on the site only; the AI tools never receive them.

### Then, for every change

```bash
git diff packages/cv-data/src                 # every changed line is a claim on the site
pnpm --filter @mirelnan/cv-data test          # references, phases, order, unlinked skills, phone numbers
pnpm --filter @mirelnan/db db:seed            # db:migrate first only if the schema changed
pnpm --filter @mirelnan/web build             # the page is prerendered from the database
```

- Commit `src/` (and `scripts/skills-config.ts` when it changed), never the generator inputs in
  `scripts/input/` (git-ignored).
- When the CV changed, replace `apps/web/public/mirel-nan-cv.pdf` with the new export without the phone
  number, and check it for phone traces (text, links, metadata) before committing it.

## What catches mistakes

| Where            | What it rejects                                                                                                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The generator    | an unknown skill, a "Technologies" line without matrix rows, two phases for one skill                                                                                                             |
| `domain` schemas | unknown keys (e.g. a phone field), invalid periods, phases outside their experience                                                                                                               |
| `cv.test.ts`     | unknown references, roles out of order, skills without a role or project, competencies that are skills, phone-like numbers, future releases, a related skill that is a CV skill or points at none |
| The seed         | invalid data, before it touches the database                                                                                                                                                      |
| Pre-commit hooks | secrets (gitleaks) and the owner's private list of excluded topics                                                                                                                                |
