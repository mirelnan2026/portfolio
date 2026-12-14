import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
 * The route is a composition root: what it decides is the order of its limits, which limit is counted, and when the
 * chat is closed. Everything behind it is faked here; the handler and the limiter have their own tests.
 */

type Limit = (request: Request) => Promise<Response | null>;

const fake = vi.hoisted(() => ({
  /** What each rate limit answers, by policy name; `null` lets the request through. */
  limits: new Map<string, Response>(),
  /** The policy names in the order the route asked them. */
  asked: [] as string[],
  policies: [] as Record<string, unknown>[],
  recordLimit: vi.fn(),
  recordTurn: vi.fn(),
  handle: vi.fn((_request: Request, _deps: unknown) =>
    Promise.resolve(Response.json({ ok: true })),
  ),
  reportError: vi.fn(),
}));

vi.mock("@vercel/functions", () => ({ waitUntil: () => undefined }));
vi.mock("@/server/rate-limit", () => ({
  createRateLimit: (policy: Record<string, unknown> & { name: string }): Limit => {
    fake.policies.push(policy);
    return (_request) => {
      fake.asked.push(policy.name);
      return Promise.resolve(fake.limits.get(policy.name) ?? null);
    };
  },
}));
vi.mock("@/server/env", () => import("@/server/env"));
vi.mock("@/features/chat/messages", () => import("@/features/chat/messages"));
vi.mock("@/features/chat/handler", () => ({ handleChatRequest: fake.handle }));
vi.mock("@/server/chat-stats", () => ({
  createChatStats: () => ({ recordLimit: fake.recordLimit, recordTurn: fake.recordTurn }),
}));
vi.mock("@/server/anthropic", () => ({ createAnthropicClient: () => ({ fake: "client" }) }));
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
      "workflow",
      "languages",
      "education",
      "products",
    ].map((port) => [port, { port }]),
  ),
}));

const { POST } = await import("./route");

// Fictitious: 43 base64url characters, the 32 bytes the signing key needs.
const signingKey = "a".repeat(43);

function question(): Request {
  return new Request("https://mirelnan.dev/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: "Where does Mirel work?" }] }),
  });
}

const tooMany = () => new Response(null, { status: 429 });

beforeEach(() => {
  vi.stubEnv("CHAT_ENABLED", "true");
  vi.stubEnv("CHAT_GLOBAL_DAILY_LIMIT", "40");
  vi.stubEnv("CHAT_SIGNING_KEY", signingKey);
  vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-not-a-real-key");
  fake.limits.clear();
  fake.asked.length = 0;
  fake.recordLimit.mockClear();
  fake.handle.mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/chat, the limits", () => {
  const policy = (name: string) => fake.policies.find((each) => each.name === name);

  it("asks the visitor's limits before everyone's: minute, day, then global", async () => {
    await POST(question());
    expect(fake.asked).toEqual(["chat-minute", "chat-day", "chat-global"]);
    expect(fake.handle).toHaveBeenCalledOnce();
  });

  it.each([
    ["chat-minute", "minute", ["chat-minute"]],
    ["chat-day", "day", ["chat-minute", "chat-day"]],
    ["chat-global", "global", ["chat-minute", "chat-day", "chat-global"]],
  ])("answers %s's 429, counts it as %s and asks no later limit", async (name, counted, asked) => {
    const refusal = tooMany();
    fake.limits.set(name, refusal);
    const response = await POST(question());
    expect(response).toBe(refusal);
    expect(fake.recordLimit).toHaveBeenCalledExactlyOnceWith(counted);
    expect(fake.asked).toEqual(asked);
    expect(fake.handle).not.toHaveBeenCalled();
  });

  it("answers everyone's limiter that did not answer in time (503) without counting it as a limit", async () => {
    fake.limits.set("chat-global", new Response(null, { status: 503 }));
    const response = await POST(question());
    expect(response.status).toBe(503);
    expect(fake.recordLimit).not.toHaveBeenCalled();
    expect(fake.handle).not.toHaveBeenCalled();
  });

  it("refuses on a limiter timeout for every limit: the chat costs money", () => {
    for (const name of ["chat-minute", "chat-day", "chat-global"]) {
      expect(policy(name)).toMatchObject({ onTimeout: "deny", timeout: 2_000 });
    }
  });

  it("counts everyone together only in the global limit, with its own line", () => {
    expect(policy("chat-global")).toMatchObject({
      window: "24 h",
      by: "everyone",
      message: "The chat has reached its limit for today. Try again tomorrow.",
    });
    expect(policy("chat-minute")?.by).toBeUndefined();
    expect(policy("chat-day")?.by).toBeUndefined();
    expect(new Set(fake.policies.map((each) => each.message)).size).toBe(3);
  });

  it("reads everyone's daily limit from the environment", async () => {
    await POST(question());
    const requests = policy("chat-global")?.requests as () => number;
    expect(requests()).toBe(40);
  });
});

describe("POST /api/chat, without everyone's daily limit", () => {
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
      vi.stubEnv("CHAT_GLOBAL_DAILY_LIMIT", value);
      fake.reportError.mockClear();
      const fresh = await freshRoute();
      const first = await fresh.POST(question());
      const second = await fresh.POST(question());
      expect(first.status).toBe(503);
      expect(first.headers.get("Cache-Control")).toBe("no-store");
      await expect(first.json()).resolves.toEqual({
        error: "The chat is unavailable right now. Try again later.",
      });
      expect(second.status).toBe(503);
      expect(fake.asked).toEqual([]);
      expect(fake.handle).not.toHaveBeenCalled();
      expect(fake.reportError).toHaveBeenCalledOnce();
      expect(String(fake.reportError.mock.calls[0]?.[0])).toMatch(/CHAT_GLOBAL_DAILY_LIMIT/);
    },
  );

  it("opens once the limit is set, without a new instance", async () => {
    vi.stubEnv("CHAT_GLOBAL_DAILY_LIMIT", undefined);
    const fresh = await freshRoute();
    expect((await fresh.POST(question())).status).toBe(503);
    vi.stubEnv("CHAT_GLOBAL_DAILY_LIMIT", "40");
    expect((await fresh.POST(question())).status).toBe(200);
  });

  it("still answers 404 first when the flag is off", async () => {
    vi.stubEnv("CHAT_ENABLED", "false");
    vi.stubEnv("CHAT_GLOBAL_DAILY_LIMIT", undefined);
    const fresh = await freshRoute();
    expect((await fresh.POST(question())).status).toBe(404);
    expect(fake.asked).toEqual([]);
  });
});
