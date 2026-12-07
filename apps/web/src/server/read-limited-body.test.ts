import { describe, expect, it, vi } from "vitest";
import { readLimitedBody } from "./read-limited-body";

const read = (value: string) => ({ ok: true, value });
const tooLarge = { ok: false, failure: "too-large" };

const url = "https://mirelnan.dev/api/example";

/** A request whose body arrives in the given chunks, with no Content-Length, as a streamed upload does. */
function streamed(chunks: readonly Uint8Array[]) {
  const cancel = vi.fn();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
    cancel,
  });
  const request = new Request(url, { method: "POST", body, duplex: "half" } as RequestInit);
  return { request, cancel };
}

const bytes = (text: string) => new TextEncoder().encode(text);

describe("readLimitedBody", () => {
  it("reads a body under the limit as text", async () => {
    const request = new Request(url, { method: "POST", body: "hello" });
    expect(await readLimitedBody(request, 10)).toEqual(read("hello"));
  });

  it("reads a body of exactly the limit", async () => {
    const request = new Request(url, { method: "POST", body: "x".repeat(10) });
    expect(await readLimitedBody(request, 10)).toEqual(read("x".repeat(10)));
  });

  it("refuses a declared length over the limit without reading the body", async () => {
    const { request, cancel } = streamed([bytes("tiny")]);
    request.headers.set("content-length", "11");
    const getReader = vi.spyOn(ReadableStream.prototype, "getReader");
    expect(await readLimitedBody(request, 10)).toEqual(tooLarge);
    expect(getReader).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();
    getReader.mockRestore();
  });

  it("stops reading an endless body with no declared length once it passes the limit", async () => {
    const pull = vi.fn((controller: ReadableStreamDefaultController<Uint8Array>) => {
      controller.enqueue(bytes("x".repeat(6)));
    });
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({ pull, cancel });
    const request = new Request(url, { method: "POST", body, duplex: "half" } as RequestInit);
    expect(await readLimitedBody(request, 10)).toEqual(tooLarge);
    expect(cancel).toHaveBeenCalledOnce();
    expect(pull.mock.calls.length).toBeLessThanOrEqual(3);
  });

  it("counts bytes, not characters: four 3-byte characters pass 10 bytes", async () => {
    const { request } = streamed([bytes("€€€€")]);
    expect(await readLimitedBody(request, 10)).toEqual(tooLarge);
    const { request: fits } = streamed([bytes("€€€")]);
    expect(await readLimitedBody(fits, 10)).toEqual(read("€€€"));
  });

  it("decodes a character split across two chunks", async () => {
    const euro = bytes("€");
    const { request } = streamed([euro.slice(0, 1), euro.slice(1)]);
    expect(await readLimitedBody(request, 10)).toEqual(read("€"));
  });

  it("reads a request without a body as empty text", async () => {
    expect(await readLimitedBody(new Request(url, { method: "POST" }), 10)).toEqual(read(""));
  });

  it("names a body whose upload broke off unreadable, instead of throwing", async () => {
    let pulls = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        if (pulls === 1) controller.enqueue(bytes("half a body"));
        else controller.error(new TypeError("terminated"));
      },
    });
    const request = new Request(url, { method: "POST", body, duplex: "half" } as RequestInit);
    expect(await readLimitedBody(request, 1_000)).toEqual({ ok: false, failure: "unreadable" });
  });
});
