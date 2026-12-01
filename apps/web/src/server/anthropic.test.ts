import { describe, expect, it, vi } from "vitest";
import { createAnthropicClient } from "./anthropic";

vi.mock("server-only", () => ({}));

const env = { ANTHROPIC_API_KEY: "sk-ant-test-key" };

describe("createAnthropicClient", () => {
  it("uses the key from the environment", () => {
    expect(createAnthropicClient(env).apiKey).toBe("sk-ant-test-key");
  });

  it("emits no OpenTelemetry spans, so no trace context is injected into a model request", () => {
    expect(createAnthropicClient(env).openTelemetry.traces.enabled).toBe(false);
  });

  it("ignores the SDK's environment variables that would turn the spans back on", () => {
    vi.stubEnv("ANTHROPIC_OPEN_TELEMETRY", "true");
    try {
      expect(createAnthropicClient(env).openTelemetry.traces.enabled).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("refuses a missing key without echoing the environment", () => {
    expect(() => createAnthropicClient({})).toThrow(/ANTHROPIC_API_KEY/);
  });
});
