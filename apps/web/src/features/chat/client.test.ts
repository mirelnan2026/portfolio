import { chatLimits } from "@mirelnan/ai";
import { describe, expect, it } from "vitest";
import {
  canAsk,
  chatRequestBody,
  formatElapsed,
  isConversationFull,
  maxQuestionLength,
  readChatReply,
  targetIdOf,
  type ChatEntry,
  type SignedAnswer,
} from "./client";
import { chatErrors } from "./messages";

/** A signed answer as the route returns it. The browser never reads the signed fields: it sends them back as is. */
const answer: SignedAnswer = {
  role: "assistant",
  conversationId: "3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f",
  content: "Mirel worked at JWP Connatix from March 2023 to October 2026.",
  tools: ["list_experiences"],
  position: 1,
  issuedAt: "2026-11-26T10:00:00.000Z",
  expiresAt: "2026-11-26T10:15:00.000Z",
  signature: "a".repeat(64),
};

describe("chatRequestBody", () => {
  it("sends a first question alone", () => {
    expect(chatRequestBody([], "Where does Mirel work?")).toEqual({
      messages: [{ role: "user", content: "Where does Mirel work?" }],
    });
  });

  it("sends earlier answers back exactly as the server signed them, then the new question", () => {
    // The source links stay in the browser: the server never needs them back (ADR 0016).
    const entries: ChatEntry[] = [
      { role: "user", content: "Where does Mirel work?" },
      {
        role: "assistant",
        answer,
        sources: [
          { label: "JWP Connatix · Senior Frontend Engineer", href: "/#experience-jwp-connatix" },
        ],
      },
    ];
    expect(chatRequestBody(entries, "Since when?")).toEqual({
      messages: [
        { role: "user", content: "Where does Mirel work?" },
        answer,
        { role: "user", content: "Since when?" },
      ],
    });
  });

  it("trims the question, as the server does", () => {
    expect(chatRequestBody([], "  Angular?  ").messages).toEqual([
      { role: "user", content: "Angular?" },
    ]);
  });
});

describe("readChatReply", () => {
  it("keeps a signed answer whole, with every field the server will check", () => {
    expect(readChatReply(200, { answer })).toEqual({ ok: true, answer, sources: [] });
  });

  it("keeps a field it does not know, so a new signed field still comes back to the server", () => {
    const withExtra = { ...answer, issuer: "chat" };
    expect(readChatReply(200, { answer: withExtra })).toEqual({
      ok: true,
      answer: withExtra,
      sources: [],
    });
  });

  it("reads the source links that come next to the answer (ADR 0016)", () => {
    const sources = [
      { label: "JWP Connatix · Senior Frontend Engineer", href: "/#experience-jwp-connatix" },
      { label: "Angular", href: "/?skill=angular#skills" },
    ];
    expect(readChatReply(200, { answer, sources })).toEqual({ ok: true, answer, sources });
  });

  // The links come from our server, but the browser checks their shape anyway: a link is clicked, so it may only go
  // to a place on this page.
  it.each([
    ["another site", "https://example.com/#experience-sware"],
    ["a script", "javascript:alert(1)"],
    ["a protocol-relative URL", "//example.com/#skills"],
    ["a path elsewhere on the site", "/job-match#skills"],
    ["a query other than a skill", "/?q=x#skills"],
  ])("leaves out a link to %s, and keeps the answer", (_case, href) => {
    expect(readChatReply(200, { answer, sources: [{ label: "Angular", href }] })).toEqual({
      ok: true,
      answer,
      sources: [],
    });
  });

  it("shows a link once, even if it comes twice: each chip is keyed by its link", () => {
    const link = { label: "Angular", href: "/?skill=angular#skills" };
    expect(readChatReply(200, { answer, sources: [link, link] })).toEqual({
      ok: true,
      answer,
      sources: [link],
    });
  });

  it("leaves out a link without a label, and an unexpected sources field", () => {
    expect(readChatReply(200, { answer, sources: [{ label: "", href: "/#skills" }] })).toEqual({
      ok: true,
      answer,
      sources: [],
    });
    expect(readChatReply(200, { answer, sources: "Angular" })).toEqual({
      ok: true,
      answer,
      sources: [],
    });
  });

  it.each([
    ["no answer", {}],
    ["an answer that is not the assistant's", { answer: { ...answer, role: "user" } }],
    ["an answer without text", { answer: { ...answer, content: "" } }],
    ["a body that is not an object", "Mirel worked at JWP Connatix."],
  ])("treats a 200 with %s as the chat being unavailable", (_case, body) => {
    expect(readChatReply(200, body)).toEqual({
      ok: false,
      message: chatErrors.unavailable,
      restart: false,
    });
  });

  it.each([
    [429, "Too many requests. Try again later."],
    [429, chatErrors.tooFast],
    [429, chatErrors.dailyLimit],
    [503, "The service is unavailable right now. Try again later."],
    [502, "This question needs too many steps. Try a narrower one."],
    [400, "Your question is too long."],
  ])(
    "shows the server's own line for a %i: the route only ever sends generic text",
    (status, error) => {
      expect(readChatReply(status, { error })).toEqual({
        ok: false,
        message: error,
        restart: false,
      });
    },
  );

  it("asks for a new conversation when the server says this one can no longer continue", () => {
    expect(readChatReply(400, { error: chatErrors.conversationEnded })).toEqual({
      ok: false,
      message: chatErrors.conversationEnded,
      restart: true,
    });
  });

  it.each([
    ["no error line", 500, {}],
    ["an error that is not text", 502, { error: { code: 1 } }],
    ["an error line too long to be one of ours", 400, { error: "x".repeat(301) }],
    ["a body that is not JSON", 504, undefined],
  ])("falls back to a generic line for %s", (_case, status, body) => {
    expect(readChatReply(status, body)).toEqual({
      ok: false,
      message: chatErrors.unavailable,
      restart: false,
    });
  });
});

describe("canAsk", () => {
  it("uses the server's limit, so the browser never sends a question the server would refuse", () => {
    expect(maxQuestionLength).toBe(chatLimits.maxUserMessageLength);
  });

  it.each([
    ["a question", "Angular?", true],
    ["an empty field", "", false],
    ["only spaces", "   \n ", false],
    ["a question of exactly the limit", "a".repeat(chatLimits.maxUserMessageLength), true],
    ["a question over the limit", "a".repeat(chatLimits.maxUserMessageLength + 1), false],
    [
      "spaces around a question at the limit",
      ` ${"a".repeat(chatLimits.maxUserMessageLength)} `,
      true,
    ],
  ])("accepts %s: %s", (_case, question, expected) => {
    expect(canAsk(question)).toBe(expected);
  });
});

describe("isConversationFull", () => {
  const exchange = (count: number): ChatEntry[] =>
    Array.from({ length: count }, (): ChatEntry[] => [
      { role: "user", content: "Question?" },
      { role: "assistant", answer, sources: [] },
    ]).flat();

  it("leaves room for a question while the history plus it fits the server's cap", () => {
    // 9 exchanges = 18 messages; with the next question, 19: the cap.
    expect(isConversationFull(exchange(9))).toBe(false);
  });

  it("is full when one more question would pass the cap", () => {
    expect(isConversationFull(exchange(10))).toBe(true);
  });

  it("is not full at the start", () => {
    expect(isConversationFull([])).toBe(false);
  });
});

describe("formatElapsed", () => {
  it.each([
    [0, "0.0s"],
    [99, "0.0s"],
    [1_200, "1.2s"],
    [12_345, "12.3s"],
    [61_000, "61.0s"],
  ])("shows %i ms as %s", (ms, label) => {
    expect(formatElapsed(ms)).toBe(label);
  });

  it("rounds down, so the count never shows a tenth that has not passed", () => {
    expect(formatElapsed(1_299)).toBe("1.2s");
  });

  it("shows a negative duration as zero, should the clock step back", () => {
    expect(formatElapsed(-50)).toBe("0.0s");
  });
});

describe("targetIdOf", () => {
  it.each([
    ["/#experience-jwp-connatix", "experience-jwp-connatix"],
    ["/?skill=angular#skills", "skills"],
    ["/#how-i-work", "how-i-work"],
  ])("finds the element %s leads to", (href, id) => {
    expect(targetIdOf({ label: "A source", href })).toBe(id);
  });
});
