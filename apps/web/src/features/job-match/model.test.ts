import Anthropic from "@anthropic-ai/sdk";
import type { EvidenceList, ExtractedRequirement, SentRequirement } from "@mirelnan/ai";
import { describe, expect, it, vi } from "vitest";
import { extractRequest, jobMatchModel } from "./extract";
import { matchRequest } from "./match";
import { createAnthropicJobMatchModel, jobMatchCallSettings } from "./model";

const requirement: ExtractedRequirement = {
  text: "React",
  kind: "technology",
  importance: "required",
  minMonths: null,
  checkable: true,
};

const sent: SentRequirement[] = [{ id: "r1", requirement }];

const evidence: EvidenceList = {
  items: [{ id: "skill:react", text: "React (frontend): used 4 years, in roles at JWP Connatix." }],
  skillMonths: new Map([["react", 48]]),
  careerMonths: 130,
  languageLevels: new Map(),
  degrees: new Map(),
};

const description = "We are hiring a frontend engineer. You will build our product in React.";

function response(body: unknown): Anthropic.Message {
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: jobMatchModel,
    content: [{ type: "text", text: JSON.stringify(body), citations: null }],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 2_000, output_tokens: 300 },
  } as Anthropic.Message;
}

const usage = { inputTokens: 2_000, outputTokens: 300 };

/** A request as the API receives it: JSON, so the schema's parse functions drop out of the comparison. */
const asSent = (request: unknown): unknown => JSON.parse(JSON.stringify(request));

const callOptions = (signal: AbortSignal) => ({
  signal,
  timeout: jobMatchCallSettings.timeoutMs,
  maxRetries: jobMatchCallSettings.maxRetries,
});

/** A client whose one call answers with `reply` (or fails with it), recording what it was sent. */
function fakeClient(reply: Anthropic.Message | Error) {
  const create = vi.fn((_params: unknown, _options?: unknown) =>
    reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply),
  );
  return { client: { messages: { create } } as unknown as Anthropic, create };
}

function model(reply: Anthropic.Message | Error) {
  const { client, create } = fakeClient(reply);
  const reportError = vi.fn();
  return { model: createAnthropicJobMatchModel({ client, reportError }), create, reportError };
}

describe("createAnthropicJobMatchModel, extract", () => {
  it("sends the evaluations' request, with the visitor's signal, the timeout and one retry", async () => {
    const { model: extract, create } = model(
      response({ isJobDescription: false, requirements: [] }),
    );
    const signal = new AbortController().signal;
    await extract.extract(description, signal);
    expect(create).toHaveBeenCalledOnce();
    const [request, options] = create.mock.calls[0] ?? [];
    expect(asSent(request)).toEqual(asSent(extractRequest(description)));
    expect(options).toEqual(callOptions(signal));
    expect(jobMatchCallSettings).toEqual({ timeoutMs: 30_000, maxRetries: 1 });
  });

  it("returns what the reader read, with the response's tokens", async () => {
    const { model: extract } = model(
      response({ isJobDescription: true, requirements: [requirement] }),
    );
    expect(await extract.extract(description, new AbortController().signal)).toEqual({
      usage,
      ok: true,
      value: { isJobDescription: true, requirements: [requirement], atLimit: false },
    });
  });
});

describe("createAnthropicJobMatchModel, match", () => {
  it("sends the evaluations' request for the requirements and evidence given", async () => {
    const { model: match, create } = model(response({ matches: [] }));
    const signal = new AbortController().signal;
    await match.match(sent, evidence, signal);
    expect(create).toHaveBeenCalledOnce();
    const [request, options] = create.mock.calls[0] ?? [];
    expect(asSent(request)).toEqual(asSent(matchRequest(sent, evidence)));
    expect(options).toEqual(callOptions(signal));
  });

  it("checks the answer against what was sent: an evidence id it was not given is a failure", async () => {
    const { model: match } = model(
      response({
        matches: [{ requirementId: "r1", match: "strong", evidenceIds: ["skill:vue"] }],
      }),
    );
    expect(await match.match(sent, evidence, new AbortController().signal)).toEqual({
      usage,
      ok: false,
      failure: "unknown-evidence",
    });
  });

  it("returns the checked matches", async () => {
    const { model: match } = model(
      response({
        matches: [{ requirementId: "r1", match: "strong", evidenceIds: ["skill:react"] }],
      }),
    );
    expect(await match.match(sent, evidence, new AbortController().signal)).toEqual({
      usage,
      ok: true,
      value: [
        {
          requirementId: "r1",
          match: "strong",
          evidenceIds: ["skill:react"],
          years: null,
          similarTo: [],
          rules: [],
          namedSkills: ["react"],
          unlisted: false,
        },
      ],
    });
  });
});

describe("createAnthropicJobMatchModel, a call that throws", () => {
  const signal = () => new AbortController().signal;

  it("names a timeout, with no tokens, and reports it", async () => {
    const error = new Anthropic.APIConnectionTimeoutError();
    const { model: extract, reportError } = model(error);
    expect(await extract.extract(description, signal())).toEqual({
      usage: { inputTokens: 0, outputTokens: 0 },
      ok: false,
      failure: "timeout",
    });
    expect(reportError).toHaveBeenCalledExactlyOnceWith(error);
  });

  it.each([
    [
      "an API error",
      new Anthropic.InternalServerError(500, undefined, "Overloaded", new Headers()),
    ],
    ["a connection error", new Anthropic.APIConnectionError({ message: "socket hang up" })],
    ["anything else", new TypeError("fetch failed")],
  ])("names %s api-error, and reports it", async (_name, error) => {
    const { model: match, reportError } = model(error);
    expect(await match.match(sent, evidence, signal())).toEqual({
      usage: { inputTokens: 0, outputTokens: 0 },
      ok: false,
      failure: "api-error",
    });
    expect(reportError).toHaveBeenCalledExactlyOnceWith(error);
  });

  it("names a cancelled request aborted, and reports nothing: the visitor left", async () => {
    const controller = new AbortController();
    controller.abort();
    const { model: extract, reportError } = model(new Anthropic.APIUserAbortError());
    expect(await extract.extract(description, controller.signal)).toEqual({
      usage: { inputTokens: 0, outputTokens: 0 },
      ok: false,
      failure: "aborted",
    });
    expect(reportError).not.toHaveBeenCalled();
  });
});
