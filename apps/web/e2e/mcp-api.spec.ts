import { expect, test } from "@playwright/test";

/*
 * The MCP server's route on the production build (CI builds it with MCP_ENABLED=true). Only the checks that come
 * before the rate limits run here: CI has no Upstash, so a request that reached a limit would fail, which is exactly
 * what these tests rule out. The order of the later checks is covered by the route's unit test, and the protocol by
 * the server's tests with the SDK's own client.
 */

const toolsList = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" });
const accept = "application/json, text/event-stream";

test("refuses a request from another site's page before any limit", async ({ request }) => {
  const response = await request.post("/api/mcp", {
    headers: { origin: "https://attacker.example", "content-type": "application/json", accept },
    data: toolsList,
  });
  expect(response.status()).toBe(403);
  expect(response.headers()["cache-control"]).toBe("no-store");
  expect(await response.json()).toEqual({ error: "Forbidden." });
});

test("refuses a body that is not declared JSON before any limit", async ({ request }) => {
  const response = await request.post("/api/mcp", {
    headers: { "content-type": "text/plain", accept },
    data: toolsList,
  });
  expect(response.status()).toBe(415);
});

test("answers GET and DELETE with 405: a stateless server has no session to open or end", async ({
  request,
}) => {
  expect(
    (await request.get("/api/mcp", { headers: { accept: "text/event-stream" } })).status(),
  ).toBe(405);
  expect((await request.delete("/api/mcp")).status()).toBe(405);
});
