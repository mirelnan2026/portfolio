# Job match preview test

A manual pass over job match (`/job-match`) on a Vercel preview, before it is switched on for production
(`JOB_MATCH_ENABLED` and `JOB_MATCH_GLOBAL_DAILY_LIMIT` for Production; [runbook](runbook.md)). The evaluations
(`apps/web/evals/job-match`) grade each model call on its own; this pass checks what they cannot: the real route and
its limits, the stream of stages, the page on a real phone, and whether a result reads right to a recruiter.

## Before you start

- Open the pull request's preview (Vercel login required) on a desktop browser and on a real phone.
- **Rate limits are real:** 2 analyses a minute and 5 per 24 hours per IP, plus everyone's daily limit on Preview.
  Section A has four analyses and B one; keep a second device or day for any retry.
- **Paste only synthetic descriptions**, never a real ad: the ones below are the evaluation cases' own, in
  `apps/web/evals/job-match/extract-cases.ts` (copy the text between the backticks of the case's `description`;
  the two AI cases share the `tidewell` constant).
- Each analysis costs about half a cent on Haiku 5.5; the Console workspace limit applies.
- Note the result of every row: ✅ as expected, ⚠️ acceptable but worth a note, ❌ wrong. For ⚠️ and ❌, take a
  screenshot of the result; the description is already in the repository.

## A. Results

| #   | Paste                                         | A good result                                                                                                                                        |
| --- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | `sections-en` (a structured English ad)       | Requirements and the responsibilities' practices (code review) as rows; no screen of the product, no benefit. Required at High, nice to have at Low. |
| A2  | `markers-ro` (Romanian)                       | Requirements in English; Angular with "2 years asked" from "Minim 2 ani"; NgRx and Docker ("Constituie un avantaj") at Low; no benefit.              |
| A3  | `ai-in-responsibilities` (AI only in passing) | "Integrate AI features" is a row; Strong or Partial with the site's AI work as evidence, "Owned" only on owned highlights.                           |
| A4  | `non-tech-role` (far from the CV)             | Mostly Missing, "Not in the CV." under each; a low band, said plainly; no evidence stretched to fit.                                                 |

For each of A1 to A4, also check:

- every piece of evidence is the data's own words, and its link opens the right role, skill or case study in the same
  tab; Back returns to the result with the importances as they were;
- a requirement with years shows the years asked next to the CV's ("TypeScript · 4 years, 5 years asked");
- changing an importance moves the bar and the summary, never the rows, and makes no request;
- "How it is calculated" opens and its table adds up.

## B. Not a job description, and the page's states

| #   | Do                                               | Expected                                                                                                                               |
| --- | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | Paste `not-a-job-cv` (a CV, not an ad)           | The fixed reply, as an alert under the buttons; the earlier result stays, with the line saying which description it belongs to.        |
| B2  | Start an analysis, then press Cancel             | Focus back on "Analyse the match"; the earlier result comes back; no error. (Cancelled requests still count towards the limit.)        |
| B3  | Empty field, 150 characters, the same text again | "Analyse the match" stays focusable, `aria-disabled`; empty: no line, the guide describes it; else the reason as one line; no request. |
| B4  | During an analysis                               | The page moves to the result's heading; the stage line goes "Step 1 of 2…", "Step 2 of 2…"; no seconds are shown.                      |

## C. Devices and access

- **Phone (real device):** the table becomes stacked cards; no sideways scroll; the importance `<select>` opens the
  native picker; the link from the hero's card and from the menu sheet both open the page.
- **Keyboard only (desktop):** Tab reaches the field, the button, each importance and each evidence link in order;
  focus is always visible and never under the sticky header.
- **Dark theme:** the match pills, dots and the coverage bar stay readable.

## After the pass

- Read `jobmatch:stats:preview:<day>` in Upstash: `requests` equals the analyses run, `outcome:not-a-job-description`
  is 1, and nothing under `failed:*`. The Vercel logs hold one `job_match` line per analysis, with no description text.
- Compare the Console's usage for the dev workspace with the counters' `costMicroUsd`.
- Write the notes into the pull request or the working plan; a ❌ becomes an evaluation case before any fix
  ([monitoring](monitoring.md#from-a-signal-to-a-change)).
