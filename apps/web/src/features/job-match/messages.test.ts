import { describe, expect, it } from "vitest";
import { descriptionOpening, earlierResultLine, openingLength } from "./messages";

describe("descriptionOpening", () => {
  it("keeps a short description whole, with no ellipsis", () => {
    expect(descriptionOpening("Senior Frontend Engineer, React")).toBe(
      "Senior Frontend Engineer, React",
    );
  });

  it("keeps a description of exactly the length whole", () => {
    const text = "a".repeat(openingLength);
    expect(descriptionOpening(text)).toBe(text);
  });

  it("cuts a longer one at the last whole word, without the punctuation before the cut", () => {
    // "streaming" runs past the limit: it goes whole, never as "stream".
    const text =
      "We are hiring a Senior Frontend Engineer, to build our streaming platform with React and TypeScript.";
    const opening = descriptionOpening(text);
    expect(opening).toBe("We are hiring a Senior Frontend Engineer, to build our…");
    expect(opening.length).toBeLessThanOrEqual(openingLength + 1);
  });

  it("keeps a word that ends exactly at the limit", () => {
    const word = `I ${"a".repeat(openingLength - 2)}`;
    expect(descriptionOpening(`${word} more words`)).toBe(`${word}…`);
  });

  it("drops a trailing comma or dash before the ellipsis", () => {
    const text = `${"word ".repeat(10)}end, and – the rest of the description goes on`;
    expect(descriptionOpening(text)).not.toMatch(/[,–-]…$/u);
  });

  it("collapses line breaks and runs of spaces into one space", () => {
    expect(descriptionOpening("  Senior Engineer\n\n\tReact   and TypeScript ")).toBe(
      "Senior Engineer React and TypeScript",
    );
  });

  it("never splits an emoji at the cut", () => {
    const opening = descriptionOpening(`${"x".repeat(openingLength - 1)}😀abc and more`);
    expect(opening).toBe(`${"x".repeat(openingLength - 1)}😀…`);
    expect(opening.isWellFormed()).toBe(true);
  });

  it("keeps an opening made only of punctuation rather than leave nothing", () => {
    expect(descriptionOpening(`${"-".repeat(70)} Senior Engineer`)).toBe(
      `${"-".repeat(openingLength)}…`,
    );
  });

  it("cuts inside a first word longer than the limit", () => {
    expect(descriptionOpening("x".repeat(200))).toBe(`${"x".repeat(openingLength)}…`);
  });
});

describe("earlierResultLine", () => {
  it("names the description the result answered, by its opening", () => {
    expect(earlierResultLine("Senior Frontend Engineer, React")).toBe(
      "This result is for the previous description, which starts: “Senior Frontend Engineer, React”",
    );
  });
});
