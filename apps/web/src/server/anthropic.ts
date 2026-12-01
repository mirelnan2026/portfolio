import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { readAnthropicEnv } from "./env";

/**
 * The Claude client for the server. It is created on the first chat request, with the key read from the
 * environment. `server-only` stops client code from importing it, so the key never reaches the browser.
 *
 * No OpenTelemetry spans: the site does no tracing (ADR 0014). With them on, the SDK injects its span's context,
 * which is not the active one, and Sentry's propagator logged a warning on every model request (preview pass,
 * 2026-12-01). Off, the requests carry no trace headers and nothing is logged.
 */
export function createAnthropicClient(env: Record<string, string | undefined>): Anthropic {
  const { ANTHROPIC_API_KEY } = readAnthropicEnv(env);
  return new Anthropic({ apiKey: ANTHROPIC_API_KEY, openTelemetry: false });
}
