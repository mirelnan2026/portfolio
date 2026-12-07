/**
 * Reads a request's body as text, but never more than `maxBytes`: a body that declares a larger `Content-Length` is
 * refused before it is read, and one that declares none (or lies) is cut off as soon as it passes the limit. Null
 * means too large. Shared by every API route that reads a body, so none of them can be made to buffer megabytes.
 */
export async function readLimitedBody(request: Request, maxBytes: number): Promise<string | null> {
  const declared = request.headers.get("content-length");
  if (declared !== null && Number(declared) > maxBytes) {
    return null;
  }
  if (request.body === null) {
    return "";
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let next = await reader.read();
  while (!next.done) {
    size += next.value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(next.value);
    next = await reader.read();
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}
