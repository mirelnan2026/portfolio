import { descriptionLimits } from "@mirelnan/ai";
import type { AnalyseBlocker } from "./reducer";

/** The limits as the counter writes them ("10,000"), so a changed limit changes the lines too. */
const minLength = descriptionLimits.minLength.toLocaleString("en-US");
const maxLength = descriptionLimits.maxLength.toLocaleString("en-US");

/**
 * The lines job match shows a visitor, shared by the route (which sends them) and the page (which shows them). No
 * server-only code here, so the client can import it. One generic line for every failure after the request: the
 * reason is counted and reported, never shown (ADR 0018).
 */
export const jobMatchMessages = {
  /** The fixed reply to text that is not a job description; it repeats the guide under the field (ADR 0018). */
  notAJobDescription:
    "This doesn't look like a job description. Paste one job description: its requirements and responsibilities.",
  /** The page checks the length first, so only a request built by hand reads this. */
  invalid: "This text can't be analysed. Paste one job description of 200 to 10,000 characters.",
  unavailable: "Job match is unavailable right now. Try again later.",
  // One line per rate limit, as in the chat: no numbers and no exact time, only whether to wait a minute or a day.
  tooFast: "You've started several analyses in a row. Try again in a minute.",
  dailyLimit: "You've reached today's limit of analyses. Try again tomorrow.",
  /** Every visitor's analyses together, so the line does not blame this visitor (owner decision, 2026-12-07). */
  globalLimit: "Job match has reached its limit for today. Try again tomorrow.",
} as const;

/**
 * Why the page got no analysis, by name (owner decision, 2026-12-07: a failure is a name, never a sentence): the
 * route's own line read back, or `unavailable` for anything else (a network error, a body that is not ours). A
 * cancelled request is not a failure the visitor reads, so it has no line.
 */
export type JobMatchPageFailure =
  "too-fast" | "daily-limit" | "global-limit" | "invalid" | "unavailable";

/** The line the page shows for each failure: the same lines the route sends, so both sides say the same thing. */
export const pageFailureLines = {
  "too-fast": jobMatchMessages.tooFast,
  "daily-limit": jobMatchMessages.dailyLimit,
  "global-limit": jobMatchMessages.globalLimit,
  invalid: jobMatchMessages.invalid,
  unavailable: jobMatchMessages.unavailable,
} as const satisfies Record<JobMatchPageFailure, string>;

/**
 * Why "Analyse the match" cannot run, said next to it (it stays focusable, `aria-disabled`, with this line as its
 * description). A running analysis has no line: the status line and Cancel say it.
 */
export const blockerLines = {
  empty: "Paste a job description to analyse it.",
  "too-short": `Paste at least ${minLength} characters to analyse.`,
  "too-long": `Shorten it to ${maxLength} characters or fewer to analyse.`,
  unchanged: "Already analysed: change the text to analyse it again.",
} as const satisfies Record<Exclude<AnalyseBlocker, "running">, string>;

/** The status line while an analysis runs: the route's stage, or the request on its way before the first one. */
export const stageLines = {
  sending: "Analysing the description…",
  extracting: "Step 1 of 2: reading the requirements in the description…",
  matching: "Step 2 of 2: matching them against the CV…",
} as const;

/** About this many characters of a description name it in a line. */
export const openingLength = 60;

/**
 * The opening of a description, to name it in a line: its first characters with the whitespace collapsed, cut at the
 * last whole word within `openingLength` (or inside a first word longer than that), with "…" when it was cut.
 */
export function descriptionOpening(text: string): string {
  // By characters, not UTF-16 units, so an emoji at the cut is never split in half (code review, 2026-12-08).
  const flat = Array.from(text.replace(/\s+/g, " ").trim());
  if (flat.length <= openingLength) return flat.join("");
  // The last space up to one character past the limit: a word that ends exactly at it is kept whole.
  const lastSpace = flat.lastIndexOf(" ", openingLength);
  const cut = flat.slice(0, lastSpace > 0 ? lastSpace : openingLength).join("");
  // Punctuation before the ellipsis goes, unless nothing else is left ("———— …" stays as typed).
  const trimmed = cut.replace(/[\s,;:.\-–—]+$/u, "");
  return `${trimmed === "" ? cut : trimmed}…`;
}

/** Under the heading of a result that came back after a request that gave none (ADR 0018, 2026-12-08). */
export function earlierResultLine(analysedText: string): string {
  return `This result is for the previous description, which starts: “${descriptionOpening(analysedText)}”`;
}
