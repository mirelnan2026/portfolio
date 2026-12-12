/**
 * What a skill on a row made Partial by the related skills adds after its years ("similar to Vue.js"): the
 * technologies the requirement asked that the CV does not name, from the owner's list, never the model's words. Null
 * on any other row.
 */
export function similarToText(similarTo: readonly string[]): string | null {
  if (similarTo.length === 0) return null;
  const last = similarTo.at(-1) ?? "";
  const names = similarTo.length === 1 ? last : `${similarTo.slice(0, -1).join(", ")} and ${last}`;
  return `similar to ${names}`;
}
