import type { CvRepositories } from "@mirelnan/ai";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { createMcpRequestHandler, mcpMaxBodyBytes } from "./handler";
import type * as Server from "./server";
import type { McpServerDeps } from "./server";

// The real server, unless a test makes building it fail (a fault the SDK does not answer itself).
const failure = vi.hoisted(() => ({
  next: undefined as Error | undefined,
  /** A server that builds but fails to connect: a failure inside the SDK's serving, not in our factory. */
  brokenConnect: false,
}));
vi.mock("./server", async (importOriginal) => {
  const actual = await importOriginal<typeof Server>();
  return {
    ...actual,
    createMcpServer: (deps: McpServerDeps) => {
      if (failure.next) throw failure.next;
      if (failure.brokenConnect) {
        const server = actual.createMcpServer(deps);
        vi.spyOn(server, "connect").mockRejectedValue(new Error("transport detail 10.0.0.1"));
        return server;
      }
      return actual.createMcpServer(deps);
    },
  };
});

const url = "https://mirelnan.dev/api/mcp";

const workflow = [{ slug: "specify", title: "Specify", body: "Spec first.", sourceSlug: "cv" }];
// The names read for the links after a result: none needed for the working method's.
const none = { list: () => Promise.resolve([]) };
const repos = {
  workflow: { list: () => Promise.resolve(workflow) },
  experiences: none,
  skills: none,
  caseStudies: none,
} as unknown as CvRepositories;

function handler(reportError = vi.fn()) {
  const recordTool = vi.fn();
  const recordExchange = vi.fn();
  return {
    handle: createMcpRequestHandler({
      repos,
      now: () => new Date("2026-12-15"),
      reportError,
      recordTool,
      recordRead: vi.fn(),
      recordExchange,
      summary: () => Promise.resolve("# Summary"),
    }),
    reportError,
    recordTool,
    recordExchange,
  };
}

/** A JSON-RPC message as a client posts it. */
function post(body: string, headers: Record<string, string> = {}): Request {
  return new Request(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...headers,
    },
    body,
  });
}

const toolsList = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" });

describe("createMcpRequestHandler", () => {
  it("serves the SDK's own client over HTTP: handshake, tool list and a call", async () => {
    const { handle } = handler();
    const client = new Client({ name: "test", version: "0.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(url), {
        fetch: (input, init) => handle(new Request(input, init)),
      }),
    );
    onTestFinished(() => client.close());
    expect((await client.listTools()).tools).toHaveLength(8);
    const result = await client.callTool({ name: "get_workflow", arguments: {} });
    expect(result.content).toEqual([
      { type: "text", text: JSON.stringify(workflow) },
      {
        type: "text",
        text: JSON.stringify({
          links: [{ label: "How Mirel works", url: "https://mirelnan.dev/#how-i-work" }],
        }),
      },
    ]);
  });

  it("advertises and serves the summary and the prompt over HTTP", async () => {
    const { handle } = handler();
    const client = new Client({ name: "test", version: "0.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(url), {
        fetch: (input, init) => handle(new Request(input, init)),
      }),
    );
    onTestFinished(() => client.close());
    expect(client.getServerCapabilities()).toMatchObject({ resources: {}, prompts: {} });
    expect((await client.listResources()).resources.map(({ uri }) => uri)).toEqual([
      "cv://summary",
    ]);
    expect((await client.listPrompts()).prompts.map(({ name }) => name)).toEqual(["assess_fit"]);
  });

  it("counts every answered request, and the client's own name only from its handshake", async () => {
    const { handle, recordExchange, recordTool } = handler();
    const client = new Client({ name: "claude-code", version: "2.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(url), {
        fetch: (input, init) => handle(new Request(input, init)),
      }),
    );
    onTestFinished(() => client.close());
    await client.callTool({ name: "get_workflow", arguments: {} });
    const exchanges = recordExchange.mock.calls.map(([exchange]) => exchange as unknown);
    // initialize, notifications/initialized, the GET for a stream (405), then the call. The GET reaches the SDK
    // here; on the site Next answers it before the route, so it is never counted there.
    expect(exchanges[0]).toEqual({ status: 200, client: "claude-code" });
    expect(exchanges.slice(1)).toEqual([
      { status: 202, client: undefined },
      { status: 405, client: undefined },
      { status: 200, client: undefined },
    ]);
    expect(recordTool).toHaveBeenCalledExactlyOnceWith("get_workflow", "ok");
  });

  it("answers a 2025-era request with no handshake before it, since nothing is kept between requests", async () => {
    const response = await handler().handle(post(toolsList));
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('"name":"get_workflow"');
  });

  it("refuses a body over the limit with 413 before it is parsed", async () => {
    const big = JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
      params: { padding: "a".repeat(mcpMaxBodyBytes) },
    });
    const { handle, recordExchange } = handler();
    expect((await handle(post(big))).status).toBe(413);
    expect(recordExchange).toHaveBeenCalledExactlyOnceWith({ status: 413, client: undefined });
  });

  it("accepts a body just under the limit", async () => {
    const message = { jsonrpc: "2.0", id: 1, method: "tools/list", params: { padding: "" } };
    const room = mcpMaxBodyBytes - JSON.stringify(message).length;
    const body = JSON.stringify({ ...message, params: { padding: "a".repeat(room) } });
    expect(body.length).toBe(mcpMaxBodyBytes);
    expect((await handler().handle(post(body))).status).not.toBe(413);
  });

  it.each(["GET", "DELETE"])(
    "answers %s with 405: there is no session to open or end",
    async (method) => {
      const response = await handler().handle(
        new Request(url, { method, headers: { accept: "text/event-stream" } }),
      );
      expect(response.status).toBe(405);
    },
  );

  it("leaves a malformed request to the SDK's own answer, with nothing reported", async () => {
    const { handle, reportError } = handler();
    expect((await handle(post("{not json"))).status).toBe(400);
    expect((await handle(post(toolsList, { "content-type": "text/plain" }))).status).toBe(415);
    expect(reportError).not.toHaveBeenCalled();
  });

  it("answers a failure building the server with the SDK's generic 500 and reports that error once", async () => {
    const error = new Error("connect ECONNREFUSED 10.0.0.1:5432");
    failure.next = error;
    onTestFinished(() => {
      failure.next = undefined;
    });
    const { handle, reportError, recordExchange } = handler();
    const response = await handle(post(toolsList));
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("ECONNREFUSED");
    expect(reportError).toHaveBeenCalledExactlyOnceWith(error);
    expect(recordExchange).toHaveBeenCalledExactlyOnceWith({ status: 500, client: undefined });
  });

  it("reports any other 500 by its status alone, never its cause", async () => {
    failure.brokenConnect = true;
    onTestFinished(() => {
      failure.brokenConnect = false;
    });
    const { handle, reportError } = handler();
    const response = await handle(post(toolsList));
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("10.0.0.1");
    expect(reportError).toHaveBeenCalledExactlyOnceWith(new Error("The MCP endpoint answered 500"));
  });
});
