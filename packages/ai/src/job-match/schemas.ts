import { z } from "zod";

/**
 * Limits on what the two job match calls may return (ADR 0018, amended 2026-12-06). Structured outputs cannot
 * enforce lengths or counts, so the SDK moves them into the schema's descriptions for the model and checks them
 * again when it parses: a result over a limit is a generic error. The model reads the limits too, and keeps to them:
 * given 45 requirements it returned the first 40 (2026-12-06), so a result at the limit is shown with a warning that
 * the rest were not analysed (ADR 0018).
 */
export const jobMatchLimits = {
  /**
   * 50 descriptions read: the longest listed 30 requirements and desirables before its responsibilities added
   * any, so 30 would have failed a well-formed description.
   */
  maxRequirements: 40,
  /** A short noun phrase, so the summary's sentences read naturally around it. */
  maxRequirementLength: 160,
  /** 50 years: a sanity bound on a duration the description writes, not a rule about candidates. */
  maxMonthsAsked: 600,
  /** Evidence ids cited for one requirement. */
  maxEvidencePerRequirement: 5,
} as const;

/** `language` and `education` have their own evidence (`language:<code>`, `education:<slug>`), so their own kind. */
export const requirementKinds = [
  "technology",
  "practice",
  "domain",
  "leadership",
  "language",
  "education",
  "logistics",
  "other",
] as const;

export const requirementImportances = ["required", "nice-to-have"] as const;

export const matchLevels = ["strong", "partial", "missing"] as const;

const requirementSchema = z.strictObject({
  text: z
    .string()
    .trim()
    .min(1)
    .max(jobMatchLimits.maxRequirementLength)
    .describe('A short noun phrase in English, such as "CI/CD" or "5+ years of React".'),
  kind: z.enum(requirementKinds),
  importance: z.enum(requirementImportances),
  minMonths: z
    .int()
    .min(1)
    .max(jobMatchLimits.maxMonthsAsked)
    .nullable()
    .describe(
      "The experience asked, in months (3 years = 36), only when the description writes a number; otherwise null.",
    ),
  checkable: z.boolean().describe("false for what a CV cannot show."),
});

/** What the extract call returns: the job description's requirements, and nothing else from it. */
export const extractResultSchema = z.strictObject({
  isJobDescription: z.boolean(),
  requirements: z.array(requirementSchema).max(jobMatchLimits.maxRequirements),
});

const requirementMatchSchema = z.strictObject({
  requirementId: z.string().min(1).describe("The id the requirement was sent with."),
  match: z.enum(matchLevels),
  evidenceIds: z
    .array(z.string().min(1))
    .max(jobMatchLimits.maxEvidencePerRequirement)
    .describe("Ids from the evidence list; none for missing."),
});

/**
 * What the match call returns: one entry per checkable requirement, a level and the evidence ids, and no text: the
 * page shows nothing the model wrote about the owner, only labels and links built from the cited records (ADR 0018,
 * 2026-12-06). Only its shape is checked here; that every
 * requirement is answered once and every id exists is checked against what was sent.
 */
export const matchResultSchema = z.strictObject({
  matches: z.array(requirementMatchSchema).max(jobMatchLimits.maxRequirements),
});

export type RequirementKind = (typeof requirementKinds)[number];
export type RequirementImportance = (typeof requirementImportances)[number];
export type MatchLevel = (typeof matchLevels)[number];
export type ExtractedRequirement = z.infer<typeof requirementSchema>;
export type ExtractResult = z.infer<typeof extractResultSchema>;
export type RequirementMatch = z.infer<typeof requirementMatchSchema>;
export type MatchResult = z.infer<typeof matchResultSchema>;
