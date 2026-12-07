/**
 * The limits on a pasted job description, counted on the cleaned text (ADR 0018): under 200 characters there is too
 * little to read requirements from; over 10 000 the visitor pasted the page around it. Characters are UTF-16 units
 * (`String.length`) of the text `cleanDescription` returns, never of the text as pasted: the page's counter and its
 * limits measure the same cleaned text, so the counter never accepts what the route refuses.
 */
export const descriptionLimits = {
  minLength: 200,
  maxLength: 10_000,
} as const;

/**
 * Characters a person cannot see, which a description never needs and an instruction can hide in (ADR 0018,
 * amended 2026-12-06), written as escapes so the source shows what it removes:
 * - Unicode tag characters (U+E0000 to U+E007F), which spell ASCII invisibly;
 * - zero-width characters (U+200B to U+200D, U+2060, U+FEFF), the Mongolian vowel separator (U+180E) and the soft
 *   hyphen (U+00AD);
 * - bidirectional controls (U+200E, U+200F, U+061C, U+202A to U+202E, U+2066 to U+2069), which reorder what is shown;
 * - control characters (C0 and C1, DEL), except the tab and the line feed a pasted text keeps.
 */
const invisible =
  // eslint-disable-next-line no-control-regex -- removing control characters is the point of this pattern
  /[\u{E0000}-\u{E007F}\u200B-\u200D\u2060\uFEFF\u180E\u00AD\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069\u0000-\u0008\u000B-\u001F\u007F-\u009F]/gu;

/** Every kind of line break a paste can carry: CRLF, a lone CR, and the Unicode line and paragraph separators. */
const lineBreak = /\r\n?|[\u2028\u2029]/g;

/**
 * Cleans a pasted job description before anything reads or measures it: NFKC first (full-width letters, ligatures and
 * no-break spaces become their plain forms, so a rule written for "React" also reads it in full-width letters), then
 * every line break made a line feed, then the invisible characters removed, then the ends trimmed. The meaning never
 * changes: only what a reader could not see, or sees the same, is touched. Shared by the route and the evaluations,
 * so they send the model the same text.
 */
export function cleanDescription(text: string): string {
  return text.normalize("NFKC").replace(lineBreak, "\n").replace(invisible, "").trim();
}
