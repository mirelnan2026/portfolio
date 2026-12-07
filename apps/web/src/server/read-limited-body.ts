import { fail, ok, type Result } from "@mirelnan/domain";

/** Why a body was not read: it is larger than the limit, or its upload broke off (the client left mid-upload). */
export type BodyFailure = "too-large" | "unreadable";

/**
 * Reads a request's body as text, but never more than `maxBytes`: a body that declares a larger `Content-Length` is
 * refused before it is read, and one that declares none (or lies) is cut off as soon as it passes the limit. A body
 * whose stream fails (the client dropped the connection mid-upload) is a failure with a name, never a thrown error,
 * so the route still answers, counts and logs it. Shared by every API route that reads a body, so none of them can be
 * made to buffer megabytes.
 */
export async function readLimitedBody(
  request: Request,
  maxBytes: number,
): Promise<Result<string, BodyFailure>> {
  const declared = request.headers.get("content-length");
  if (declared !== null && Number(declared) > maxBytes) {
    return fail("too-large");
  }
  if (request.body === null) {
    return ok("");
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    let next = await reader.read();
    while (!next.done) {
      size += next.value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return fail("too-large");
      }
      chunks.push(next.value);
      next = await reader.read();
    }
  } catch {
    return fail("unreadable");
  }
  return ok(new TextDecoder().decode(Buffer.concat(chunks)));
}
