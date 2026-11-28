import type { ErrorEvent } from "@sentry/nextjs";
import { describe, expect, it } from "vitest";
import { scrubErrorEvent } from "./scrub-error-event";

// Fictitious: an event shaped like one Sentry builds for a failed chat request, with every field that could carry
// visitor data filled in.
function chatFailure(): ErrorEvent {
  return {
    type: undefined,
    event_id: "0123456789abcdef0123456789abcdef",
    exception: { values: [{ type: "APIConnectionTimeoutError", value: "Request timed out." }] },
    tags: { feature: "chat" },
    environment: "preview",
    request: {
      method: "POST",
      url: "https://mirelnan.dev/api/chat?visitor=someone",
      query_string: "visitor=someone",
      data: '{"messages":[{"role":"user","content":"a visitor question"}]}',
      headers: { "x-real-ip": "203.0.113.7", "user-agent": "a visitor browser" },
      cookies: { session: "not-a-real-cookie" },
      env: { REMOTE_ADDR: "203.0.113.7" },
    },
    user: { ip_address: "203.0.113.7", id: "someone" },
    breadcrumbs: [{ category: "console", message: "chat turn failed: a visitor question" }],
    extra: { body: "a visitor question" },
  };
}

describe("scrubErrorEvent", () => {
  it("keeps what the error is: its type, message, tags and environment", () => {
    const scrubbed = scrubErrorEvent(chatFailure());
    expect(scrubbed.exception).toEqual(chatFailure().exception);
    expect(scrubbed.tags).toEqual({ feature: "chat" });
    expect(scrubbed.environment).toBe("preview");
  });

  it("keeps the method and the path of the request, without its query string", () => {
    const scrubbed = scrubErrorEvent(chatFailure());
    expect(scrubbed.request).toEqual({ method: "POST", url: "https://mirelnan.dev/api/chat" });
  });

  it("removes the request body, headers, cookies, query and environment: the question and the address", () => {
    const text = JSON.stringify(scrubErrorEvent(chatFailure()));
    expect(text).not.toContain("a visitor question");
    expect(text).not.toContain("203.0.113.7");
    expect(text).not.toContain("not-a-real-cookie");
    expect(text).not.toContain("visitor=someone");
    expect(text).not.toContain("a visitor browser");
  });

  it("removes the user, the breadcrumbs and the extra data, which can repeat what the visitor sent", () => {
    const scrubbed = scrubErrorEvent(chatFailure());
    expect(scrubbed.user).toBeUndefined();
    expect(scrubbed.breadcrumbs).toBeUndefined();
    expect(scrubbed.extra).toBeUndefined();
  });

  it("does not change the event it was given", () => {
    const event = chatFailure();
    scrubErrorEvent(event);
    expect(event).toEqual(chatFailure());
  });

  it("passes an event without a request through, with nothing added", () => {
    const event: ErrorEvent = { type: undefined, exception: { values: [{ type: "Error" }] } };
    expect(scrubErrorEvent(event)).toEqual(event);
  });

  it("keeps a url it cannot parse out of the event rather than sending it whole", () => {
    const event: ErrorEvent = { type: undefined, request: { url: "not a url?visitor=someone" } };
    expect(JSON.stringify(scrubErrorEvent(event))).not.toContain("visitor=someone");
  });
});
