import { cleanDescription, descriptionLimits } from "@mirelnan/ai";
import { fail, ok, type Result } from "@mirelnan/domain";
import { z } from "zod";
import { type BodyFailure, readLimitedBody } from "../../server/read-limited-body";

/**
 * The most a job match request may weigh (ADR 0018): 10 000 characters of up to 4 bytes, plus the JSON around them. A
 * real description of 10 000 characters is at most about 30 KB in UTF-8, so the limit only stops what is not one.
 */
export const maxJobMatchBodyBytes = 48 * 1024;

/**
 * Why a job match request was refused before any model call, each counted as `failed:request:<reason>`: the body was
 * too large to read or its upload broke off, it was not `{ description }` as JSON, or the cleaned description was
 * shorter or longer than the limits (a visitor who left mid-upload is counted as abandoned instead). The page checks
 * the lengths first, so the visitor reads one generic line for all of them.
 */
export type RequestFailure = BodyFailure | "invalid" | "too-short" | "too-long";

/** What the rest of the pipeline reads: only the description, cleaned. */
export interface JobMatchInput {
  description: string;
}

const bodySchema = z.strictObject({ description: z.string() });

/**
 * Reads a job match request: the body measured before it is read, then parsed, then the description cleaned
 * (`cleanDescription`: NFKC, invisible characters removed) and only then measured, so the limits count what the model
 * will read and an instruction hidden in invisible characters cannot pass them.
 */
export async function parseJobMatchRequest(
  request: Request,
): Promise<Result<JobMatchInput, RequestFailure>> {
  const read = await readLimitedBody(request, maxJobMatchBodyBytes);
  if (!read.ok) return read;
  const text = read.value;

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return fail("invalid");
  }
  const body = bodySchema.safeParse(json);
  if (!body.success) return fail("invalid");

  const description = cleanDescription(body.data.description);
  if (description.length < descriptionLimits.minLength) return fail("too-short");
  if (description.length > descriptionLimits.maxLength) return fail("too-long");
  return ok({ description });
}
