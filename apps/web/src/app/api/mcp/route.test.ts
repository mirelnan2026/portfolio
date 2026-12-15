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
vi.mock("@/features/mcp/repositories", () => ({
  withSlugsFromLists: (repos: unknown) => ({ withSlugs: repos }),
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
  });

  it("refuses a body that is not JSON (415) before any limit", async () => {
    const response = await POST(message({ "content-type": "text/plain" }));
    expect(response.status).toBe(415);
    expect(fake.gateAsked).toBe(0);
    expect(fake.asked).toEqual([]);
  });

  it("turns a flood away at the instance's gate, before any Upstash limit", async () => {
    fake.gate = tooMany();
    const response = await POST(message());
    expect(response.status).toBe(429);
    expect(fake.asked).toEqual([]);
    expect(fake.handle).not.toHaveBeenCalled();
  });

  it.each([
    ["mcp-global", ["mcp-global"]],
    ["mcp-minute", ["mcp-global", "mcp-minute"]],
    ["mcp-day", ["mcp-global", "mcp-minute", "mcp-day"]],
  ])("stops at %s and asks no limit after it", async (name, asked) => {
    fake.limits.set(name, tooMany());
    const response = await POST(message());
    expect(response.status).toBe(429);
    expect(fake.asked).toEqual(asked);
    expect(fake.handle).not.toHaveBeenCalled();
  });

  it("passes a 503 of a limit that cannot answer in time on as it is", async () => {
    fake.limits.set("mcp-minute", new Response(null, { status: 503 }));
    expect((await POST(message())).status).toBe(503);
    expect(fake.handle).not.toHaveBeenCalled();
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
    },
  );
});

describe("/api/mcp, the wiring", () => {
  it("sets the limits decided: 10 a minute and 80 a day per client, everyone's from the environment", () => {
    const byName = new Map(fake.policies.map((policy) => [policy.name, policy]));
    expect(byName.get("mcp-minute")).toMatchObject({ requests: 10, window: "1 m" });
    expect(byName.get("mcp-day")).toMatchObject({ requests: 80, window: "24 h" });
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
    expect(fake.handlerDeps?.repos).toEqual({ withSlugs: fake.cachedPorts });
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
});
