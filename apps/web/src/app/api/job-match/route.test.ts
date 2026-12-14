import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
 * The route is a composition root: what it decides is the order of its checks, which limit is counted, and what it
 * hands the handler. Everything behind it is faked here; the handler, the limiter and the guards have their own tests.
 */

type Limit = (request: Request) => Promise<Response | null>;

const fake = vi.hoisted(() => ({
  /** What each rate limit answers, by policy name; `null` lets the request through. */
  limits: new Map<string, Response>(),
  /** The policy names in the order the route asked them. */
  asked: [] as string[],
  policies: [] as Record<string, unknown>[],
  recordLimit: vi.fn(),
  recordAnalysis: vi.fn(),
  handle: vi.fn((_request: Request, _deps: unknown) =>
    Promise.resolve(Response.json({ ok: true })),
  ),
  loadEvidence: vi.fn(() => Promise.resolve({})),
  createClient: vi.fn(() => ({ fake: "client" })),
  reportError: vi.fn(),
}));

vi.mock("@vercel/functions", () => ({ waitUntil: () => undefined }));
vi.mock("@mirelnan/ai", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  loadEvidence: fake.loadEvidence,
}));
vi.mock("@/server/rate-limit", () => ({
  createRateLimit: (policy: Record<string, unknown> & { name: string }): Limit => {
    fake.policies.push(policy);
    return (_request) => {
      fake.asked.push(policy.name);
      return Promise.resolve(fake.limits.get(policy.name) ?? null);
    };
  },
}));
// The real guards: their order relative to the limits is part of what the route decides.
vi.mock("@/server/request-guards", () => import("@/server/request-guards"));
vi.mock("@/server/env", () => import("@/server/env"));
vi.mock("@/features/job-match/messages", () => import("@/features/job-match/messages"));
vi.mock("@/features/job-match/handler", () => ({ handleJobMatchRequest: fake.handle }));
vi.mock("@/features/job-match/model", () => ({
  createAnthropicJobMatchModel: () => ({ fake: "model" }),
}));
vi.mock("@/features/job-match/stats", () => ({
  createJobMatchStats: () => ({
    recordLimit: fake.recordLimit,
    recordAnalysis: fake.recordAnalysis,
  }),
}));
vi.mock("@/server/anthropic", () => ({ createAnthropicClient: fake.createClient }));
vi.mock("@/server/error-reporting", () => ({ reportError: fake.reportError }));
vi.mock("@/server/stats-store", () => ({ redisStatsStore: vi.fn() }));
vi.mock("@/server/upstash", () => ({ upstashRedis: vi.fn() }));
vi.mock("@/server/container", () => ({
  cachedRepositories: Object.fromEntries(
    [
      "profile",
      "experiences",
      "projects",
      "skills",
      "caseStudies",
      "languages",
      "education",
      "products",
      "workflow",
    ].map((port) => [port, { port }]),
  ),
}));

const { POST, maxDuration } = await import("./route");

const url = "https://mirelnan.dev/api/job-match";

function analysis(headers: Record<string, string> = {}): Request {
  return new Request(url, {
    method: "POST",
    headers: { origin: "https://mirelnan.dev", "content-type": "application/json", ...headers },
    body: JSON.stringify({ description: "A job description." }),
  });
}

const tooMany = () => new Response(null, { status: 429 });

beforeEach(() => {
  vi.stubEnv("JOB_MATCH_ENABLED", "true");
  vi.stubEnv("JOB_MATCH_GLOBAL_DAILY_LIMIT", "40");
  fake.limits.clear();
  fake.asked.length = 0;
  fake.recordLimit.mockClear();
  fake.recordAnalysis.mockClear();
  fake.handle.mockClear();
  fake.loadEvidence.mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/job-match, the kill switch", () => {
  it.each([["false"], [""], ["TRUE"], ["1"]])(
    "answers 404 when JOB_MATCH_ENABLED is %j, before any check or limit",
    async (value) => {
      vi.stubEnv("JOB_MATCH_ENABLED", value);
      const response = await POST(analysis());
      expect(response.status).toBe(404);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(fake.asked).toEqual([]);
      expect(fake.handle).not.toHaveBeenCalled();
    },
  );
});

describe("POST /api/job-match, the checks before the model", () => {
  it("refuses another site's page (403) before any limit, so it uses no one's allowance", async () => {
    const response = await POST(analysis({ origin: "https://attacker.example" }));
    expect(response.status).toBe(403);
    expect(fake.asked).toEqual([]);
    expect(fake.handle).not.toHaveBeenCalled();
  });

  it("refuses a body that is not JSON (415) before any limit", async () => {
    const response = await POST(analysis({ "content-type": "text/plain" }));
    expect(response.status).toBe(415);
    expect(fake.asked).toEqual([]);
  });

  it("asks the visitor's limits before everyone's: minute, day, then global", async () => {
    await POST(analysis());
    expect(fake.asked).toEqual(["job-match-minute", "job-match-day", "job-match-global"]);
  });

  it.each([
    ["job-match-minute", "minute", ["job-match-minute"]],
    ["job-match-day", "day", ["job-match-minute", "job-match-day"]],
    ["job-match-global", "global", ["job-match-minute", "job-match-day", "job-match-global"]],
  ])(
    "answers %s's 429, counts it as %s and asks no later limit",
    async (policy, counted, asked) => {
      const refusal = tooMany();
      fake.limits.set(policy, refusal);
      const response = await POST(analysis());
      expect(response).toBe(refusal);
      expect(fake.recordLimit).toHaveBeenCalledExactlyOnceWith(counted);
      expect(fake.asked).toEqual(asked);
      expect(fake.handle).not.toHaveBeenCalled();
    },
  );

  it("answers a limiter that did not answer in time (503) without counting it as a limit", async () => {
    fake.limits.set("job-match-day", new Response(null, { status: 503 }));
    const response = await POST(analysis());
    expect(response.status).toBe(503);
    expect(fake.recordLimit).not.toHaveBeenCalled();
    expect(fake.handle).not.toHaveBeenCalled();
  });
});

describe("POST /api/job-match, the limits", () => {
  const policy = (name: string) => fake.policies.find((each) => each.name === name);

  it("refuses on a limiter timeout for every limit: job match costs money", () => {
    for (const name of ["job-match-minute", "job-match-day", "job-match-global"]) {
      expect(policy(name)).toMatchObject({ onTimeout: "deny", timeout: 2_000 });
    }
  });

  it("gives each limit its own line, and only the global one counts everyone together", () => {
    expect(policy("job-match-minute")).toMatchObject({ requests: 2, window: "1 m" });
    expect(policy("job-match-day")).toMatchObject({ requests: 5, window: "24 h" });
    expect(policy("job-match-global")).toMatchObject({ window: "24 h", by: "everyone" });
    const lines = fake.policies.map((each) => each.message);
    expect(new Set(lines).size).toBe(3);
    expect(policy("job-match-minute")?.by).toBeUndefined();
    expect(policy("job-match-day")?.by).toBeUndefined();
  });

  it("reads everyone's daily limit from the environment, on the first request", async () => {
    await POST(analysis());
    const requests = policy("job-match-global")?.requests as () => number;
    expect(requests()).toBe(40);
  });
});

describe("POST /api/job-match, an analysis", () => {
  it("hands the request to the handler once every check passed, with its dependencies", async () => {
    const request = analysis();
    const response = await POST(request);
    await expect(response.json()).resolves.toEqual({ ok: true });
    expect(fake.handle).toHaveBeenCalledOnce();
    const [handled, deps] = fake.handle.mock.calls[0] ?? [];
    expect(handled).toBe(request);
    expect(deps).toMatchObject({ model: { fake: "model" } });
  });

  it("reads the evidence through its seven ports only, never the products", async () => {
    await POST(analysis());
    const deps = fake.handle.mock.calls[0]?.[1] as { loadEvidence: (month: string) => unknown };
    await deps.loadEvidence("2026-12");
    expect(fake.loadEvidence).toHaveBeenCalledOnce();
    const [ports, month] = (fake.loadEvidence.mock.calls[0] ?? []) as unknown as [object, string];
    expect(Object.keys(ports).toSorted()).toEqual([
      "caseStudies",
      "education",
      "experiences",
      "industries",
      "languages",
      "projects",
      "skills",
    ]);
    expect(month).toBe("2026-12");
  });

  it("counts the handler's analysis", async () => {
    await POST(analysis());
    const deps = fake.handle.mock.calls[0]?.[1] as { record: (stats: unknown) => void };
    const stats = { outcome: "abandoned" };
    deps.record(stats);
    expect(fake.recordAnalysis).toHaveBeenCalledExactlyOnceWith(stats);
  });

  it("creates the Anthropic client on the first analysis, once per instance", async () => {
    // A fresh instance of the route: the module above already holds its client.
    vi.resetModules();
    const fresh = await import("./route");
    const before = fake.createClient.mock.calls.length;
    await fresh.POST(analysis({ origin: "https://attacker.example" }));
    expect(fake.createClient.mock.calls.length - before).toBe(0);
    await fresh.POST(analysis());
    await fresh.POST(analysis());
    expect(fake.createClient.mock.calls.length - before).toBe(1);
  });

  it("allows the platform the time of two calls with a retry each", () => {
    expect(maxDuration).toBe(150);
  });
});

describe("POST /api/job-match, without everyone's daily limit", () => {
  /** A fresh instance of the route, which has not read the limit yet. */
  async function freshRoute() {
    vi.resetModules();
    return import("./route");
  }

  it.each([
    ["missing", undefined],
    ["invalid", "many"],
  ])(
    "is closed when the limit is %s: a generic 503, before any limit, reported once",
    async (_case, value) => {
      vi.stubEnv("JOB_MATCH_GLOBAL_DAILY_LIMIT", value);
      fake.reportError.mockClear();
      const fresh = await freshRoute();
      const first = await fresh.POST(analysis());
      const second = await fresh.POST(analysis());
      expect(first.status).toBe(503);
      expect(first.headers.get("Cache-Control")).toBe("no-store");
      await expect(first.json()).resolves.toEqual({
        error: "Job match is unavailable right now. Try again later.",
      });
      expect(second.status).toBe(503);
      expect(fake.asked).toEqual([]);
      expect(fake.handle).not.toHaveBeenCalled();
      expect(fake.reportError).toHaveBeenCalledOnce();
      expect(String(fake.reportError.mock.calls[0]?.[0])).toMatch(/JOB_MATCH_GLOBAL_DAILY_LIMIT/);
    },
  );

  it("opens once the limit is set, without a new instance", async () => {
    vi.stubEnv("JOB_MATCH_GLOBAL_DAILY_LIMIT", undefined);
    const fresh = await freshRoute();
    expect((await fresh.POST(analysis())).status).toBe(503);
    vi.stubEnv("JOB_MATCH_GLOBAL_DAILY_LIMIT", "40");
    expect((await fresh.POST(analysis())).status).toBe(200);
  });

  it("still refuses another site's page first (403): the configuration is not its business", async () => {
    vi.stubEnv("JOB_MATCH_GLOBAL_DAILY_LIMIT", undefined);
    const fresh = await freshRoute();
    const response = await fresh.POST(analysis({ origin: "https://attacker.example" }));
    expect(response.status).toBe(403);
  });

  it("still answers 404 first when the flag is off", async () => {
    vi.stubEnv("JOB_MATCH_ENABLED", "false");
    vi.stubEnv("JOB_MATCH_GLOBAL_DAILY_LIMIT", undefined);
    const fresh = await freshRoute();
    expect((await fresh.POST(analysis())).status).toBe(404);
  });
});
