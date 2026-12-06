import type { ExtractedRequirement } from "./schemas";

/** The same requirement, whatever its case or spacing: "React " and "react" are one. */
function sameTextKey(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Merges requirements the extract call returned twice (ADR 0018): two selects named "Importance for React" would be
 * ambiguous to a screen reader, and the same requirement would count twice. The first keeps its place, text, kind
 * and checkability; it takes the stricter of the two on what a repeat can raise: `required` over `nice-to-have`,
 * and the larger duration asked.
 */
export function mergeRequirements(
  requirements: readonly ExtractedRequirement[],
): ExtractedRequirement[] {
  const merged = new Map<string, ExtractedRequirement>();

  for (const requirement of requirements) {
    const key = sameTextKey(requirement.text);
    const first = merged.get(key);
    if (first === undefined) {
      merged.set(key, { ...requirement, text: requirement.text.trim().replace(/\s+/g, " ") });
      continue;
    }
    merged.set(key, {
      ...first,
      importance:
        first.importance === "required" || requirement.importance === "required"
          ? "required"
          : "nice-to-have",
      minMonths: largerMonths(first.minMonths, requirement.minMonths),
    });
  }

  return [...merged.values()];
}

function largerMonths(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return Math.max(a, b);
}
