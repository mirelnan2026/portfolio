import { toYearMonth } from "@mirelnan/domain";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
 * The route is a composition root: what it decides is the order of its checks and what it hands the MCP handler.
 * The limiter, the handler and the server are faked here; each has its own tests. The guards are the real ones.
 */

type Limit = (request: Request) => Promise<Response | null>;

const fake = vi.hoisted(() => ({
  /** What each rate limit answers, by policy name; `null` lets the request through. */
  limits: new Map<string, Response>(),
  /** The policy names in the order the route asked them. */
  asked: [] as string[],
  policies: [] as Record<string, unknown>[],
  gate: null as Response | null,
  gateAsked: 0,
  gatePolicy: undefined as Record<string, unknown> | undefined,
  handle: vi.fn((_request: Request) => Promise.resolve(Response.json({ jsonrpc: "2.0" }))),
  handlerDeps: undefined as Record<string, unknown> | undefined,
  reportError: vi.fn(),
  cachedPorts: undefined as Record<string, unknown> | undefined,
  statsDeps: undefined as Record<string, unknown> | undefined,
  /** What the counters were told, in order. */
  counted: [] as unknown[][],
  /** What the summary was written from. */
  summaryArgs: undefined as unknown[] | undefined,
}));

vi.mock("server-only", () => ({}));
vi.mock("@vercel/functions", () => ({ waitUntil: () => undefined }));
vi.mock("@/server/upstash", () => ({ upstashRedis: () => ({}) }));
vi.mock("@/features/mcp/stats", () => ({
  createMcpStats: (deps: Record<string, unknown>) => {
    fake.statsDeps = deps;
    return {
      recordRefusal: (refusal: string) => fake.counted.push(["refusal", refusal]),
      recordTool: (name: string, outcome: string) => fake.counted.push(["tool", name, outcome]),
      recordExchange: (exchange: unknown) => fake.counted.push(["exchange", exchange]),
      recordRead: (read: string, outcome: string) => fake.counted.push(["read", read, outcome]),
    };
  },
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
vi.mock("@/server/instance-gate", () => ({
  createInstanceGate: (policy: Record<string, unknown>) => {
    fake.gatePolicy = policy;
    return () => {
      fake.gateAsked += 1;
      return fake.gate;
    };
  },
}));
vi.mock("@/server/request-guards", () => import("@/server/request-guards"));
vi.mock("@/server/env", () => import("@/server/env"));
vi.mock("@/server/error-reporting", () => ({ reportError: fake.reportError }));
vi.mock("@/server/cached-repositories", () => ({
  cachedReads: (ports: Record<string, unknown>) => {
    fake.cachedPorts = ports;
    return ports;
  },
}));
// Each read answers with its port's name, so the summary's records can be told apart.
const reads = vi.hoisted(() => ({
  profile: { get: () => Promise.resolve("profile") },
  ...Object.fromEntries(
    ["experiences", "projects", "skills", "caseStudies", "workflow", "education", "languages"].map(
      (port) => [port, { list: () => Promise.resolve([port]) }],
    ),
  ),
}));
vi.mock("@/features/mcp/repositories", () => ({
  withSlugsFromLists: (repos: unknown) => ({ withSlugs: repos, ...reads }),
}));
vi.mock("@/features/portfolio/llms", () => ({
  siteSummary: (...args: unknown[]) => {
    fake.summaryArgs = args;
    return "# Summary";
  },
}));
vi.mock("@/features/mcp/handler", () => ({
  createMcpRequestHandler: (deps: Record<string, unknown>) => {
    fake.handlerDeps = deps;
    return fake.handle;
  },
}));
vi.mock("@/server/container", () => ({
  repositories: Object.fromEntries(
    [
      "sources",
      "profile",
      "experiences",
      "projects",
      "skills",
      "caseStudies",
      "industries",
      "products",
      "education",
      "languages",
      "workflow",
    ].map((port) => [port, { port }]),
  ),
}));

const { POST, maxDuration } = await import("./route");

const url = "https://mirelnan.dev/api/mcp";

function message(headers: Record<string, string> = {}): Request {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
}

const tooMany = () => new Response(null, { status: 429 });

beforeEach(() => {
  vi.stubEnv("MCP_ENABLED", "true");
  vi.stubEnv("MCP_GLOBAL_DAILY_LIMIT", "500");
  fake.limits.clear();
  fake.asked.length = 0;
  fake.gate = null;
  fake.gateAsked = 0;
  fake.handle.mockClear();
  fake.counted.length = 0;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/mcp, the switch", () => {
  it.each([["false"], [""], ["TRUE"], ["1"]])(
    "answers 404 when MCP_ENABLED is %j, before any check or limit",
    async (value) => {
      vi.stubEnv("MCP_ENABLED", value);
      const response = await POST(message());
      expect(response.status).toBe(404);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(fake.asked).toEqual([]);
      expect(fake.gateAsked).toBe(0);
      expect(fake.handle).not.toHaveBeenCalled();
    },
  );
});

describe("POST /api/mcp, the checks before the server", () => {
  it("lets a client without Origin through, every limit asked, everyone's first", async () => {
    const request = message();
    const response = await POST(request);
    expect(response.status).toBe(200);
    expect(fake.gateAsked).toBe(1);
    expect(fake.asked).toEqual(["mcp-global", "mcp-minute", "mcp-day"]);
    expect(fake.handle).toHaveBeenCalledExactlyOnceWith(request);
    expect(fake.counted).toEqual([]);
  });

  it("lets this site's own page through", async () => {
    expect((await POST(message({ origin: "https://mirelnan.dev" }))).status).toBe(200);
  });

  it("refuses another site's page (403) before any limit, so it uses no one's allowance", async () => {
    const response = await POST(message({ origin: "https://attacker.example" }));
    expect(response.status).toBe(403);
    expect(fake.gateAsked).toBe(0);
    expect(fake.asked).toEqual([]);
    expect(fake.handle).not.toHaveBeenCalled();
    expect(fake.counted).toEqual([["refusal", "origin"]]);
  });

  it("refuses a body that is not JSON (415) before any limit", async () => {
    const response = await POST(message({ "content-type": "text/plain" }));
    expect(response.status).toBe(415);
    expect(fake.gateAsked).toBe(0);
    expect(fake.asked).toEqual([]);
    // A client's mistake, not a signal: not counted.
    expect(fake.counted).toEqual([]);
  });

  it("turns a flood away at the instance's gate, before any Upstash limit", async () => {
    fake.gate = tooMany();
    const response = await POST(message());
    expect(response.status).toBe(429);
    expect(fake.asked).toEqual([]);
    expect(fake.handle).not.toHaveBeenCalled();
    expect(fake.counted).toEqual([["refusal", "gate"]]);
  });

  it.each([
    ["mcp-global", ["mcp-global"], "global"],
    ["mcp-minute", ["mcp-global", "mcp-minute"], "minute"],
    ["mcp-day", ["mcp-global", "mcp-minute", "mcp-day"], "day"],
  ])("stops at %s, asks no limit after it and counts it", async (name, asked, counted) => {
    fake.limits.set(name, tooMany());
    const response = await POST(message());
    expect(response.status).toBe(429);
    expect(fake.asked).toEqual(asked);
    expect(fake.handle).not.toHaveBeenCalled();
    expect(fake.counted).toEqual([["refusal", counted]]);
  });

  it("passes a 503 of a limit that cannot answer in time on as it is, counted as a timeout", async () => {
    fake.limits.set("mcp-minute", new Response(null, { status: 503 }));
    expect((await POST(message())).status).toBe(503);
    expect(fake.handle).not.toHaveBeenCalled();
    expect(fake.counted).toEqual([["refusal", "timeout"]]);
  });
});

describe("POST /api/mcp, everyone's limit not configured", () => {
  it.each([
    ["missing", undefined],
    ["invalid", "lots"],
  ])(
    "closes the server with a generic 503 when it is %s, before any limit, reported once",
    async (_case, value) => {
      vi.resetModules();
      fake.reportError.mockClear();
      vi.stubEnv("MCP_GLOBAL_DAILY_LIMIT", value);
      const fresh = await import("./route");
      for (const _ of [1, 2]) {
        const response = await fresh.POST(message());
        expect(response.status).toBe(503);
        expect(response.headers.get("Cache-Control")).toBe("no-store");
        expect(await response.json()).toEqual({
          error: "The service is unavailable right now. Try again later.",
        });
      }
      expect(fake.gateAsked).toBe(0);
      expect(fake.asked).toEqual([]);
      expect(fake.handle).not.toHaveBeenCalled();
      expect(fake.reportError).toHaveBeenCalledOnce();
      expect(fake.reportError).toHaveBeenCalledWith(expect.any(Error), { feature: "mcp" });
      // The owner's configuration, reported to Sentry: not a refusal to count.
      expect(fake.counted).toEqual([]);
    },
  );
});

describe("/api/mcp, the wiring", () => {
  it("sets the limits decided: 30 a minute and 200 a day per client, everyone's from the environment", () => {
    const byName = new Map(fake.policies.map((policy) => [policy.name, policy]));
    expect(byName.get("mcp-minute")).toMatchObject({ requests: 30, window: "1 m" });
    expect(byName.get("mcp-day")).toMatchObject({ requests: 200, window: "24 h" });
    const global = byName.get("mcp-global");
    expect(global).toMatchObject({ window: "24 h", by: "everyone" });
    expect((global?.requests as () => number)()).toBe(500);
    for (const policy of fake.policies) {
      expect(policy).toMatchObject({ timeout: 2_000, onTimeout: "deny" });
    }
    expect(fake.gatePolicy).toEqual({ requests: 60, windowMs: 60_000 });
  });

  it("gives the server its own cached reads of the eight CV ports, never products, slugs from the lists", () => {
    expect(Object.keys(fake.cachedPorts ?? {}).sort()).toEqual(
      [
        "caseStudies",
        "education",
        "experiences",
        "languages",
        "profile",
        "projects",
        "skills",
        "workflow",
      ].sort(),
    );
    expect(fake.handlerDeps?.repos).toMatchObject({ withSlugs: fake.cachedPorts });
  });

  it("writes the summary as /llms.txt does, from the server's own reads, with the tenure up to this month", async () => {
    const text = await (fake.handlerDeps?.summary as () => Promise<string>)();
    expect(text).toBe("# Summary");
    expect(fake.summaryArgs).toEqual([
      {
        profile: "profile",
        experiences: ["experiences"],
        projects: ["projects"],
        skills: ["skills"],
        caseStudies: ["caseStudies"],
        workflow: ["workflow"],
        education: ["education"],
        languages: ["languages"],
      },
      toYearMonth(new Date()),
      "https://mirelnan.dev",
    ]);
  });

  it("reports the server's errors under the mcp feature, with nothing else", () => {
    fake.reportError.mockClear();
    const error = new Error("boom");
    (fake.handlerDeps?.reportError as (error: unknown) => void)(error);
    expect(fake.reportError).toHaveBeenCalledExactlyOnceWith(error, { feature: "mcp" });
  });

  it("stops within 30 seconds", () => {
    expect(maxDuration).toBe(30);
  });

  it("writes the counters at most every 20 s and 120 times a day per instance, the window inside maxDuration", () => {
    expect(fake.statsDeps).toMatchObject({ windowMs: 20_000, maxWritesPerDay: 120 });
    // The write that ends a window waits in `waitUntil`: past maxDuration the platform would stop it first.
    expect(fake.statsDeps?.windowMs as number).toBeLessThan(maxDuration * 1000);
  });

  it("counts by environment, development without one", () => {
    expect(fake.statsDeps?.environment).toBe("development");
  });

  it("reports a failed counter write under its own feature", () => {
    fake.reportError.mockClear();
    const error = new Error("upstash");
    (fake.statsDeps?.reportError as (error: unknown) => void)(error);
    expect(fake.reportError).toHaveBeenCalledExactlyOnceWith(error, { feature: "mcp-stats" });
  });

  it("hands the server and the handler the counters for tool calls, reads and answered requests", () => {
    (fake.handlerDeps?.recordTool as (name: string, outcome: string) => void)("search_cv", "ok");
    (fake.handlerDeps?.recordRead as (read: string, outcome: string) => void)(
      "resource:summary",
      "unavailable",
    );
    (fake.handlerDeps?.recordExchange as (exchange: unknown) => void)({ status: 200, client: "x" });
    expect(fake.counted).toEqual([
      ["tool", "search_cv", "ok"],
      ["read", "resource:summary", "unavailable"],
      ["exchange", { status: 200, client: "x" }],
    ]);
  });
});
