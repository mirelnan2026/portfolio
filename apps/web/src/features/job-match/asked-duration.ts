/**
 * The experience a description asks for, as it wrote it (ADR 0018): whole years in years ("5 years", "1 year"),
 * anything else in months ("6 months", "18 months" for "1.5 years"), so the page never rounds what was asked. Shown
 * after the evidence ("4 years, 5 years asked") and in the summary ("the 5 years asked").
 */
export function askedDuration(months: number): string {
  if (months % 12 === 0) {
    const years = months / 12;
    return years === 1 ? "1 year" : `${String(years)} years`;
  }
  return months === 1 ? "1 month" : `${String(months)} months`;
}
