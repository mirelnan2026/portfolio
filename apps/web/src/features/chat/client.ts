import { chatLimits } from "@mirelnan/ai";
import { z } from "zod";
import { chatErrors } from "./messages";

/** The server's limit, so the browser never sends a question the route would refuse. */
export const maxQuestionLength = chatLimits.maxUserMessageLength;

/**
 * A signed answer. The browser reads only `content`; every other field goes back to the server untouched, so the
 * schema is loose: a field added later survives the round trip without a client change.
 */
const signedAnswerSchema = z.looseObject({
  role: z.literal("assistant"),
  content: z.string().min(1),
});
export type SignedAnswer = z.infer<typeof signedAnswerSchema>;

/**
 * A source chip as the server sends it, next to the answer (ADR 0016). The link may only lead to a place on the home
 * page: a fragment, with a skill selection at most. Anything else is dropped, even though only our server sends them.
 */
const sourceLinkSchema = z.strictObject({
  label: z.string().min(1).max(200),
  href: z.string().regex(/^\/(?:\?skill=[a-z0-9-]+)?#[a-z0-9-]+$/),
});
export type SourceLink = z.infer<typeof sourceLinkSchema>;

/** The id of the element a source link leads to: the part after `#`, which every accepted link has. */
export function targetIdOf(link: SourceLink): string {
  return link.href.slice(link.href.indexOf("#") + 1);
}

export type ChatEntry =
  | { role: "user"; content: string }
  | { role: "assistant"; answer: SignedAnswer; sources: SourceLink[] };

export type ChatReply =
  | { ok: true; answer: SignedAnswer; sources: SourceLink[] }
  | { ok: false; message: string; restart: boolean };

/** Longer than any line the route sends: anything longer did not come from us, so it is not shown. */
const maxErrorLength = 300;
const answerBodySchema = z.object({ answer: signedAnswerSchema, sources: z.unknown().optional() });
const errorBodySchema = z.object({ error: z.string().min(1).max(maxErrorLength) });

const unavailable: ChatReply = { ok: false, message: chatErrors.unavailable, restart: false };

/** The request body: the history as the browser holds it, signed answers as they came, then the new question. */
export function chatRequestBody(entries: readonly ChatEntry[], question: string) {
  return {
    messages: [
      ...entries.map((entry) =>
        entry.role === "user" ? { role: "user", content: entry.content } : entry.answer,
      ),
      { role: "user", content: question.trim() },
    ],
  };
}

/**
 * The links that have the expected shape, each once: a link that does not fit is left out, never the answer, and a
 * repeated one would be a second chip with the same key.
 */
function linksOf(sources: unknown): SourceLink[] {
  if (!Array.isArray(sources)) {
    return [];
  }
  const links = new Map<string, SourceLink>();
  for (const source of sources) {
    const parsed = sourceLinkSchema.safeParse(source);
    if (parsed.success && !links.has(parsed.data.href)) {
      links.set(parsed.data.href, parsed.data);
    }
  }
  return [...links.values()];
}

/** What the visitor sees for a response: the answer with its links, the route's own generic line, or a fallback. */
export function readChatReply(status: number, body: unknown): ChatReply {
  if (status === 200) {
    const parsed = answerBodySchema.safeParse(body);
    return parsed.success
      ? { ok: true, answer: parsed.data.answer, sources: linksOf(parsed.data.sources) }
      : unavailable;
  }
  const parsed = errorBodySchema.safeParse(body);
  if (!parsed.success) {
    return unavailable;
  }
  const message = parsed.data.error;
  return { ok: false, message, restart: message === chatErrors.conversationEnded };
}

export function canAsk(question: string): boolean {
  const length = question.trim().length;
  return length > 0 && length <= maxQuestionLength;
}

/** The route takes at most `maxMessages`, ending with a question: one more must still fit. */
export function isConversationFull(entries: readonly ChatEntry[]): boolean {
  return entries.length + 1 > chatLimits.maxMessages;
}

/** Seconds with one decimal, rounded down ("1.2s"): how long a question has been waiting. */
export function formatElapsed(ms: number): string {
  const tenths = Math.max(0, Math.floor(ms / 100));
  return `${(tenths / 10).toFixed(1)}s`;
}
