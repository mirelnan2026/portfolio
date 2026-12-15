import { describe, expect, it } from "vitest";
import { createInstanceGate } from "./instance-gate";

const request = new Request("https://mirelnan.dev/api/mcp", { method: "POST" });

function gate(requests: number, windowMs = 60_000) {
  let time = 1_000_000;
  const check = createInstanceGate({ requests, windowMs, now: () => time });
  return {
    check: () => check(request),
    advance: (ms: number) => {
      time += ms;
    },
  };
}

describe("createInstanceGate", () => {
  it("lets exactly the allowed number through in a window, then refuses with a generic 429", async () => {
    const { check } = gate(3);
    expect([check(), check(), check()]).toEqual([null, null, null]);
    const refusal = check();
    expect(refusal?.status).toBe(429);
    expect(refusal?.headers.get("Cache-Control")).toBe("no-store");
    await expect(refusal?.json()).resolves.toEqual({
      error: "Too many requests. Try again later.",
    });
  });

  it("says when the window ends, in whole seconds rounded up", () => {
    const { check, advance } = gate(1, 60_000);
    check();
    advance(20_500);
    expect(check()?.headers.get("Retry-After")).toBe("40");
  });

  it("starts counting again once the window has ended, and not a moment before", () => {
    const { check, advance } = gate(1, 60_000);
    check();
    advance(59_999);
    expect(check()).not.toBeNull();
    advance(1);
    expect(check()).toBeNull();
    expect(check()).not.toBeNull();
  });

  it("opens again when the window ends, however many requests it refused meanwhile", () => {
    const { check, advance } = gate(1, 60_000);
    check();
    for (let i = 0; i < 100; i += 1) check();
    advance(60_000);
    expect(check()).toBeNull();
  });

  it("keeps each gate's count apart", () => {
    const first = gate(1);
    const second = gate(1);
    first.check();
    expect(second.check()).toBeNull();
  });
});
