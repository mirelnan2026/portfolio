/**
 * A time in use, worded so it never overstates it: whole years are stated as they are, anything over is "more
 * than", and under a year is said as such. The model repeats it, so it never has a number to round up. Shared by
 * the chat's `list_skills` and job match's evidence list, so both say the same.
 */
export function tenurePhrase(months: number): string {
  const years = Math.floor(months / 12);
  if (years === 0) {
    return "less than a year";
  }
  const counted = `${String(years)} ${years === 1 ? "year" : "years"}`;
  return months % 12 === 0 ? counted : `more than ${counted}`;
}
