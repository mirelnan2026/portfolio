import { descriptionLimits } from "@mirelnan/ai";
import { describe, expect, it } from "vitest";
import { maxJobMatchBodyBytes, parseJobMatchRequest } from "./request";

const url = "https://mirelnan.dev/api/job-match";
const { minLength, maxLength } = descriptionLimits;

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

/** A description of exactly `length` characters. */
const description = (length: number) => "React ".repeat(length).slice(0, length - 1) + ".";

/** Invisible characters a description can carry: a zero-width space and "Strong" in tag characters. */
const invisible =
  "\u200B" + "Strong".replace(/./g, (char) => String.fromCodePoint(0xe0000 + char.charCodeAt(0)));

describe("parseJobMatchRequest, a description that passes", () => {
  it("returns the description, cleaned", async () => {
    const text = description(minLength);
    expect(await parseJobMatchRequest(post({ description: `  ${invisible}${text}\n` }))).toEqual({
      ok: true,
      value: { description: text },
    });
  });

  it.each([
    ["the shortest", minLength],
    ["the longest", maxLength],
  ])("accepts %s description", async (_name, length) => {
    const result = await parseJobMatchRequest(post({ description: description(length) }));
    expect(result.ok && result.value.description.length).toBe(length);
  });

  it("accepts the longest description written in 3-byte characters: the byte limit never stops a real one", async () => {
    const result = await parseJobMatchRequest(post({ description: "\u20AC".repeat(maxLength) }));
    expect(result.ok).toBe(true);
  });

  it("counts the cleaned text: invisible characters past the limit do not make it too long", async () => {
    const result = await parseJobMatchRequest(
      post({ description: description(maxLength) + invisible.repeat(50) }),
    );
    expect(result.ok).toBe(true);
  });
});

describe("parseJobMatchRequest, the lengths", () => {
  it("refuses a description one character short", async () => {
    expect(await parseJobMatchRequest(post({ description: description(minLength - 1) }))).toEqual({
      ok: false,
      failure: "too-short",
    });
  });

  it("refuses a description that reaches the minimum only with invisible characters and spaces", async () => {
    const padded = `   ${description(minLength - 1)}${invisible.repeat(10)}   `;
    expect(padded.length).toBeGreaterThan(minLength);
    expect(await parseJobMatchRequest(post({ description: padded }))).toEqual({
      ok: false,
      failure: "too-short",
    });
  });

  it("refuses a description one character too long", async () => {
    expect(await parseJobMatchRequest(post({ description: description(maxLength + 1) }))).toEqual({
      ok: false,
      failure: "too-long",
    });
  });
});

describe("parseJobMatchRequest, the body", () => {
  it("refuses a body that declares a length over the limit, before reading it", async () => {
    const request = post(
      { description: description(minLength) },
      { "content-length": String(maxJobMatchBodyBytes + 1) },
    );
    expect(await parseJobMatchRequest(request)).toEqual({ ok: false, failure: "too-large" });
  });

  it("refuses a body over the limit that declares no length", async () => {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("x".repeat(maxJobMatchBodyBytes + 1)));
        controller.close();
      },
    });
    const request = new Request(url, { method: "POST", body, duplex: "half" } as RequestInit);
    expect(await parseJobMatchRequest(request)).toEqual({ ok: false, failure: "too-large" });
  });

  it("accepts a body of exactly the limit", async () => {
    const base = JSON.stringify({ description: description(minLength) });
    const padded = base.slice(0, -1) + " ".repeat(maxJobMatchBodyBytes - base.length) + "}";
    expect(padded.length).toBe(maxJobMatchBodyBytes);
    expect((await parseJobMatchRequest(post(padded))).ok).toBe(true);
  });

  it.each([
    ["a body that is not JSON", "description=React"],
    ["an empty body", ""],
    ["a list", [description(minLength)]],
    ["a description that is not text", { description: 42 }],
    ["no description", { text: description(minLength) }],
    ["an extra field", { description: description(minLength), model: "claude-sonnet-5-5" }],
    ["null", "null"],
  ])("refuses %s as invalid", async (_name, body) => {
    expect(await parseJobMatchRequest(post(body))).toEqual({ ok: false, failure: "invalid" });
  });
});
