import { expect, test } from "@playwright/test";

/*
 * Job match's route on the production build (CI builds it with JOB_MATCH_ENABLED=true). Only the checks that come
 * before the rate limits run here: CI has no Upstash and no API key, so a request that reached a limit would fail with
 * a 500, which is exactly what these tests rule out. The order of the later checks is covered by the route's unit test.
 */

const body = JSON.stringify({ description: "A job description." });

test("refuses a request from another site before any limit or model call", async ({ request }) => {
  const response = await request.post("/api/job-match", {
    headers: { origin: "https://attacker.example", "content-type": "application/json" },
    data: body,
  });
  expect(response.status()).toBe(403);
  expect(response.headers()["cache-control"]).toBe("no-store");
  expect(await response.json()).toEqual({ error: "Forbidden." });
});

test("refuses a body that is not declared JSON before any limit", async ({ request, baseURL }) => {
  const response = await request.post("/api/job-match", {
    headers: { origin: baseURL ?? "", "content-type": "text/plain" },
    data: body,
  });
  expect(response.status()).toBe(415);
});

test("answers only POST", async ({ request }) => {
  expect((await request.get("/api/job-match")).status()).toBe(405);
});
