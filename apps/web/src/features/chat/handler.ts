import type Anthropic from "@anthropic-ai/sdk";
import {
  answerSources,
  type CvRepositories,
  type SourceCatalog,
  type ToolOutput,
} from "@mirelnan/ai";
import { toYearMonth } from "@mirelnan/domain";
import { signAssistantTurn } from "../../server/chat-turn-signature";
import { type AnswerOutcome, answerOutcome } from "./answer-outcome";
import type { SourceLink } from "./client";
import { costMicroUsd, type PricedModel } from "../../server/model-pricing";
import { parseChatRequest } from "./request";
import { sourceLinks } from "./source-links";
import { runChatTurn } from "./turn";

/** The model the evaluations ran on: a change goes through a commit and the evaluations again. */
export const chatModel: PricedModel = "claude-haiku-5-5";

/** How long a signed answer stays usable in the conversation (ADR 0010). */
const answerTtlSeconds = 15 * 60;

const noStore = { "Cache-Control": "no-store" };

/**
 * What a question's requests used and cost. The cost is priced when the question is asked, so a later price change
 * leaves past days as they were; the tokens stay as the raw fact to price again.
 */
export interface TurnCost {
  inputTokens: number;
  outputTokens: number;
  /** Millionths of a dollar, a whole number (`costMicroUsd`). */
  costMicroUsd: number;
}

/**
 * One question's counts for the chat's statistics: what kind of answer it got, the chips' ids, its number in the
 * conversation, the loop's requests and time, and what it cost. A visitor who left before the answer is counted only
 * as `abandoned` with its cost, since the requests that came back are paid for. No question, no answer text, no IP.
 */
export type TurnStats = TurnCost &
  (
    | {
        outcome: AnswerOutcome | "failed";
        sources: readonly string[];
        /** 1 for the first question of a conversation. */
        question: number;
        steps: number;
        durationMs: number;
      }
    | { outcome: "abandoned" }
  );

export interface ChatHandlerDeps {
  client: Anthropic;
  repos: CvRepositories;
  key: Buffer;
  now: () => Date;
  newConversationId: () => string;
  /** Error monitoring (ADR 0014), injected like the clock: the handler does not know Sentry. */
  reportError: (error: unknown) => void;
  /** The names the source chips are matched on and labelled with (ADR 0016), from the repositories. */
  sourceCatalog: () => Promise<SourceCatalog>;
  /** Counts the question in the chat's statistics; it must not throw or wait (the route counts in the background). */
  recordTurn: (stats: TurnStats) => void;
}

interface AnswerSources {
  ids: string[];
  links: SourceLink[];
}

const noSources: AnswerSources = { ids: [], links: [] };

/** The answer is already written: a slow read of the names must not hold it (the database has no query timeout). */
const sourceCatalogTimeoutMs = 2_000;

/** The catalog, or a rejection once the time is up; the timer is cleared either way. */
async function catalogWithin(
  load: () => Promise<SourceCatalog>,
  ms: number,
): Promise<SourceCatalog> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Loading the source names took longer than ${String(ms)} ms`));
    }, ms);
  });
  try {
    return await Promise.race([load(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The chips of an answer (ADR 0016). They are a convenience: when the names cannot be loaded in time, the answer
 * still goes out, without chips, and the failure goes to monitoring.
 */
async function sourcesOf(
  answer: string,
  outputs: readonly ToolOutput[],
  deps: Pick<ChatHandlerDeps, "sourceCatalog" | "reportError">,
): Promise<AnswerSources> {
  if (outputs.length === 0) {
    return noSources;
  }
  try {
    const catalog = await catalogWithin(deps.sourceCatalog, sourceCatalogTimeoutMs);
    const ids = answerSources(answer, outputs, catalog);
    return { ids, links: sourceLinks(ids, catalog) };
  } catch (error) {
    deps.reportError(error);
    return noSources;
  }
}

/** One chat question over HTTP: the history is verified, the model answers, and the answer comes back signed. */
export async function handleChatRequest(
  request: Request,
  deps: ChatHandlerDeps,
): Promise<Response> {
  const parsed = await parseChatRequest(request, { key: deps.key, now: deps.now() });
  if (!parsed.ok) {
    return Response.json({ error: parsed.error }, { status: parsed.status, headers: noStore });
  }

  const started = deps.now();
  const turn = await runChatTurn({
    client: deps.client,
    model: chatModel,
    messages: parsed.messages,
    repos: deps.repos,
    now: toYearMonth(started),
    signal: request.signal,
    reportError: deps.reportError,
  });
  const finished = deps.now();
  const sources = turn.ok ? await sourcesOf(turn.answer, turn.outputs, deps) : noSources;
  const durationMs = finished.getTime() - started.getTime();
  const cost: TurnCost = { ...turn.usage, costMicroUsd: costMicroUsd(chatModel, turn.usage) };
  // A visitor who left asked nothing that was answered, even when the answer was ready: only its cost is counted.
  const outcome: TurnStats["outcome"] = request.signal.aborted
    ? "abandoned"
    : turn.ok
      ? answerOutcome(turn.answer)
      : "failed";
  deps.recordTurn(
    outcome === "abandoned"
      ? { outcome, ...cost }
      : {
          outcome,
          sources: sources.ids,
          // The messages end with the question: 1, 3, 5 … messages are questions 1, 2, 3 …
          question: Math.ceil(parsed.messages.length / 2),
          steps: turn.steps,
          durationMs,
          ...cost,
        },
  );
  // What the loop did, for the server log: the outcome, tools, chips, request count, time, tokens and cost, never the
  // question, the answer or the IP.
  // eslint-disable-next-line no-console -- the one info line per turn the server keeps (ADR 0012)
  console.info(
    JSON.stringify({
      event: "chat_turn",
      ok: turn.ok,
      outcome,
      steps: turn.steps,
      tools: turn.tools,
      sources: sources.ids,
      durationMs,
      ...cost,
    }),
  );
  if (!turn.ok) {
    return Response.json({ error: turn.error }, { status: 502, headers: noStore });
  }

  // Dated when it is ready, not when the request arrived: the tool rounds can take a minute or more.
  const answer = signAssistantTurn(
    {
      content: turn.answer,
      position: parsed.messages.length,
      conversationId: parsed.conversationId ?? deps.newConversationId(),
      tools: turn.tools,
    },
    deps.key,
    finished,
    answerTtlSeconds,
  );
  // The chips go next to the signed answer, not inside it: they never go back to the model, so the server never has
  // to trust them on a later turn (ADR 0016).
  return Response.json({ answer, sources: sources.links }, { headers: noStore });
}
