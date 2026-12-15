/**
 * The checks a route runs before it reads a body or spends money, each answering a refusal or `null` (go on). A route
 * lists them in order, and `firstRefusal` stops at the first that refuses, so a later check (a rate limit that counts
 * the request) never runs for a request an earlier one turned away.
 */
export type Guard = (request: Request) => Response | null | Promise<Response | null>;

const noStore = { "Cache-Control": "no-store" };

/** The first refusal of `guards`, run one after the other, or `null` when every one lets the request through. */
export async function firstRefusal(
  request: Request,
  guards: readonly Guard[],
): Promise<Response | null> {
  for (const guard of guards) {
    const refusal = await guard(request);
    if (refusal) return refusal;
  }
  return null;
}

/**
 * Only this site's own pages may call the route: browsers send `Origin` with every `POST`, and a page on another site
 * cannot set it. A request without one (a script, `curl`) or from another origin is refused (403), so another site
 * cannot spend the route's allowance through its visitors' browsers. The origin is the one the request was made to,
 * so it holds on production, on each preview and locally.
 */
export function sameOrigin(request: Request): Response | null {
  const origin = request.headers.get("origin");
  if (origin !== null && origin === new URL(request.url).origin) return null;
  return Response.json({ error: "Forbidden." }, { status: 403, headers: noStore });
}

/**
 * For a route other programs call (the MCP server): a request without `Origin` passes, since an MCP client outside a
 * browser sends none, while one with an `Origin` passes only from this site's own pages (403 otherwise), as the MCP
 * specification requires against DNS rebinding. So a page on another site cannot spend the route's allowance through
 * its visitors' browsers either.
 */
export function noOtherSite(request: Request): Response | null {
  return request.headers.has("origin") ? sameOrigin(request) : null;
}

/**
 * The body must be declared JSON (415 otherwise). A cross-site form can post only `text/plain`, form or multipart
 * bodies without asking the browser first, so this also closes that door, and the parser never meets another format.
 */
export function jsonContentType(request: Request): Response | null {
  const mediaType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (mediaType === "application/json") return null;
  return Response.json({ error: "Unsupported media type." }, { status: 415, headers: noStore });
}
