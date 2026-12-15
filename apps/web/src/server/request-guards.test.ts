import { describe, expect, it, vi } from "vitest";
import {
  firstRefusal,
  type Guard,
  jsonContentType,
  noOtherSite,
  sameOrigin,
} from "./request-guards";

const url = "https://mirelnan.dev/api/job-match";

function post(headers: Record<string, string>, to = url): Request {
  return new Request(to, { method: "POST", headers, body: "{}" });
}

describe("firstRefusal", () => {
  const refuse = (status: number): Guard => vi.fn(() => new Response(null, { status }));
  const allow = (): Guard => vi.fn(() => null);

  it("lets the request through when no guard refuses", async () => {
    await expect(firstRefusal(post({}), [allow(), allow()])).resolves.toBeNull();
  });

  it("answers the first refusal and runs no guard after it", async () => {
    const later = refuse(429);
    const refusal = await firstRefusal(post({}), [allow(), refuse(403), later]);
    expect(refusal?.status).toBe(403);
    expect(later).not.toHaveBeenCalled();
  });

  it("waits for a guard that answers later (a rate limit)", async () => {
    const slow: Guard = () => Promise.resolve(new Response(null, { status: 429 }));
    const refusal = await firstRefusal(post({}), [allow(), slow]);
    expect(refusal?.status).toBe(429);
  });

  it("gives each guard the request", async () => {
    const guard = allow();
    const request = post({});
    await firstRefusal(request, [guard]);
    expect(guard).toHaveBeenCalledExactlyOnceWith(request);
  });

  it("lets the request through with no guards at all", async () => {
    await expect(firstRefusal(post({}), [])).resolves.toBeNull();
  });
});

describe("sameOrigin", () => {
  it.each([
    ["production", "https://mirelnan.dev", url],
    [
      "a preview",
      "https://portfolio-git-x.vercel.app",
      "https://portfolio-git-x.vercel.app/api/job-match",
    ],
    ["a local run", "http://localhost:3000", "http://localhost:3000/api/job-match"],
  ])("lets this site's own page through, on %s", (_where, origin, to) => {
    expect(sameOrigin(post({ origin }, to))).toBeNull();
  });

  it.each([
    ["no Origin (a script)", {}],
    ["another site", { origin: "https://attacker.example" }],
    ["an opaque origin", { origin: "null" }],
    ["the site over http", { origin: "http://mirelnan.dev" }],
    ["a subdomain", { origin: "https://www.mirelnan.dev" }],
    ["a look-alike that starts the same", { origin: "https://mirelnan.dev.attacker.example" }],
    ["another port", { origin: "https://mirelnan.dev:8443" }],
  ])("refuses %s with a generic 403, never cached", async (_case, headers) => {
    const refusal = sameOrigin(post(headers));
    expect(refusal?.status).toBe(403);
    expect(refusal?.headers.get("Cache-Control")).toBe("no-store");
    await expect(refusal?.json()).resolves.toEqual({ error: "Forbidden." });
  });
});

describe("noOtherSite", () => {
  const mcp = "https://mirelnan.dev/api/mcp";

  it("lets a request without Origin through: an MCP client outside a browser sends none", () => {
    expect(noOtherSite(post({}, mcp))).toBeNull();
  });

  it("lets this site's own page through", () => {
    expect(noOtherSite(post({ origin: "https://mirelnan.dev" }, mcp))).toBeNull();
  });

  it.each([
    ["another site", "https://attacker.example"],
    ["an opaque origin", "null"],
    ["an empty Origin", ""],
    ["a look-alike that starts the same", "https://mirelnan.dev.attacker.example"],
    ["a local page, as in DNS rebinding", "http://localhost:3000"],
  ])("refuses %s with the same 403 as sameOrigin", async (_case, origin) => {
    const refusal = noOtherSite(post({ origin }, mcp));
    expect(refusal?.status).toBe(403);
    expect(refusal?.headers.get("Cache-Control")).toBe("no-store");
    await expect(refusal?.json()).resolves.toEqual({ error: "Forbidden." });
  });
});

describe("jsonContentType", () => {
  it.each([
    ["application/json"],
    ["application/json; charset=utf-8"],
    ["Application/JSON"],
    [" application/json ;charset=UTF-8"],
  ])("lets %s through", (contentType) => {
    expect(jsonContentType(post({ "content-type": contentType }))).toBeNull();
  });

  it.each([
    ["missing", undefined],
    ["text/plain (a cross-site form)", "text/plain"],
    ["a form", "application/x-www-form-urlencoded"],
    ["multipart", "multipart/form-data; boundary=x"],
    ["a JSON look-alike", "application/json-patch+json"],
    ["JSON after another type", "text/plain; application/json"],
  ])("refuses a body that is %s with 415", (_case, contentType) => {
    const request =
      contentType === undefined
        ? new Request(url, { method: "POST" })
        : post({ "content-type": contentType });
    const refusal = jsonContentType(request);
    expect(refusal?.status).toBe(415);
    expect(refusal?.headers.get("Cache-Control")).toBe("no-store");
  });
});
