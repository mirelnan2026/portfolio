import { AsyncLocalStorage } from "node:async_hooks";
import { createMcpHandler, type McpServer } from "@modelcontextprotocol/server";
import { createMcpServer, type McpServerDeps } from "./server";
import type { McpExchange } from "./stats";

export interface McpRequestHandlerDeps extends McpServerDeps {
  /** Counts every request the SDK answered, with the client's name when it gave one (the counters, injected). */
  recordExchange: (exchange: McpExchange) => void;
}

/** One request's own state: whether its failure is reported, and the server built for it. */
interface ExchangeState {
  reported: boolean;
  server?: McpServer;
}

/**
 * The largest request body read, in bytes; a larger one is answered 413 before it is parsed. A real request is far
 * smaller: the largest tool input is a 200-character search, and a client's `initialize` is a few hundred bytes.
 */
export const mcpMaxBodyBytes = 32 * 1024;

/**
 * The MCP endpoint over HTTP (Streamable HTTP, stateless, ADR 0023): a new server for every request, so nothing is
 * kept between requests and any instance can answer any of them.
 *
 * - Clients of the 2025 revisions, the SDK's own client among them, are served statelessly (`legacy: "stateless"`):
 *   they still make most of the traffic. Their GET and DELETE are answered 405, since there is no session.
 * - No `subscriptions/listen` (`maxSubscriptions: 0`): the tools never change between deploys, and each open stream
 *   would hold a serverless function until the platform stops it.
 * - The default response mode: one JSON body, since no tool sends anything before its result. (`"json"` answers the
 *   same and writes a warning on every cold start.)
 * - Errors: the SDK's `onerror` also receives every malformed request (a wrong media type, invalid JSON), which is the
 *   client's mistake, so it is not used. A failure building the server is reported with its error; any other answer
 *   of 500 or more is reported by its status alone (its cause stays inside the SDK); a tool's own failure is
 *   reported by the server.
 */
export function createMcpRequestHandler(
  deps: McpRequestHandlerDeps,
): (request: Request) => Promise<Response> {
  // Whether this request's failure is already reported, so the 500 that follows is not reported twice, and the server
  // that answered it. Kept per request (the SDK hands the factory its own copy of the request), also when an instance
  // serves several at once.
  const exchange = new AsyncLocalStorage<ExchangeState>();
  const handler = createMcpHandler(
    () => {
      try {
        const server = createMcpServer(deps);
        const state = exchange.getStore();
        if (state) state.server = server;
        return server;
      } catch (error) {
        deps.reportError(error);
        const state = exchange.getStore();
        if (state) state.reported = true;
        throw error;
      }
    },
    { legacy: "stateless", maxSubscriptions: 0, maxRequestBodySize: mcpMaxBodyBytes },
  );
  return async (request) => {
    // The SDK answers every failure itself; were it to throw, the route's own error reporting would see it.
    const state: ExchangeState = { reported: false };
    const response = await exchange.run(state, () => handler.fetch(request));
    if (response.status >= 500 && !state.reported) {
      deps.reportError(new Error(`The MCP endpoint answered ${String(response.status)}`));
    }
    // The client's name, once the server has read it. A 2025-era client gives it only in `initialize`, which no
    // handler context sees: the accessor the SDK deprecated in favour of the 2026 per-request envelope is the one
    // place it is kept, and the SDK says it keeps working for both eras.
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    const client = state.server?.server.getClientVersion()?.name;
    deps.recordExchange({ status: response.status, client });
    return response;
  };
}
