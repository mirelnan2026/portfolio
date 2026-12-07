"use client";

import { ArrowUpIcon, MessageCircleIcon } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  canAsk,
  chatRequestBody,
  isConversationFull,
  maxQuestionLength,
  readChatReply,
  targetIdOf,
  type ChatEntry,
  type ChatReply,
  type SourceLink,
} from "../client";
import { useChatOpen } from "../chat-open";
import { chatErrors } from "../messages";
import { chatSuggestions } from "../suggestions";
import { ElapsedTime } from "@/components/elapsed-time";
import { ShortcutHint } from "./shortcut-hint";
import { SourceChips } from "./source-chips";

const description = "Answers come only from Mirel's CV.";

/**
 * Moves focus to the place a followed chip leads to, opened if it sits in a closed disclosure and made focusable if it
 * is not (a section or a role is not), so the next Tab continues from there rather than from the header. The dialog's
 * own return focus cannot do it: given an element that is not tabbable, it focuses the first link inside it instead.
 */
function focusTarget(id: string) {
  const target = document.getElementById(id);
  if (target === null) {
    return;
  }
  // A role that ended long ago sits in the closed "Earlier experience" disclosure. Chromium opens it for a fragment
  // link on its own; other browsers do not, and a closed disclosure's content cannot take focus.
  for (let parent = target.parentElement; parent !== null; parent = parent.parentElement) {
    if (parent instanceof HTMLDetailsElement) {
      parent.open = true;
    }
  }
  if (!target.hasAttribute("tabindex")) {
    target.setAttribute("tabindex", "-1");
  }
  target.focus();
}

/**
 * Scrolls the conversation so the last question sits at its top, as far as the content allows: the newest exchange is
 * read from its start, a long answer included. Measured against the log itself (it is the offset parent).
 */
function scrollToLastQuestion(log: HTMLElement, smooth: boolean) {
  const questions = log.querySelectorAll<HTMLElement>("[data-question]");
  const last = questions[questions.length - 1];
  if (last === undefined) {
    return;
  }
  const top = last.offsetTop - parseFloat(getComputedStyle(log).paddingTop);
  const animate = smooth && window.matchMedia("(prefers-reduced-motion: no-preference)").matches;
  log.scrollTo({ top, behavior: animate ? "smooth" : "instant" });
}

/**
 * "Ask about me": a side sheet (460px, full screen on phones) holding the conversation. The state lives here, outside
 * the sheet's content, so closing and reopening keeps it. Answers are rendered as text, never as HTML.
 */
export function ChatPanel() {
  // Shared with the hero's button and ⌘K / Ctrl+K (`ChatOpenProvider` in the root layout).
  const { open, setOpen } = useChatOpen();
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const [question, setQuestion] = useState("");
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; restart: boolean } | null>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  /** The element a followed chip leads to, read once when the panel has closed. */
  const followedRef = useRef<string | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);
  /** Set when a question is sent or answered; the next commit scrolls to it, once the entry is in the page. */
  const scrollPendingRef = useRef(false);
  /** The visitor scrolled the conversation while waiting: the answer then leaves the scroll where they put it. */
  const readerScrolledRef = useRef(false);
  const fieldId = useId();
  const suggestionsId = useId();

  const full = isConversationFull(entries);
  const pending = pendingQuestion !== null;
  /** The conversation cannot take another question: only a new one can. */
  const mustRestart = entries.length > 0 && (full || error?.restart === true);

  useLayoutEffect(() => {
    if (scrollPendingRef.current && logRef.current !== null) {
      scrollPendingRef.current = false;
      scrollToLastQuestion(logRef.current, true);
    }
  });

  /** Sends a question typed in the field, or a suggestion pressed (which leaves what the visitor is typing alone). */
  async function send(text: string, fromField: boolean) {
    if (pending || full || !canAsk(text)) {
      return;
    }
    const asked = text.trim();
    readerScrolledRef.current = false;
    scrollPendingRef.current = true;
    setPendingQuestion(asked);
    if (fromField) {
      setQuestion("");
    }
    setError(null);
    let reply: ChatReply;
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(chatRequestBody(entries, asked)),
      });
      const body: unknown = await response.json().catch(() => undefined);
      reply = readChatReply(response.status, body);
    } catch {
      // No response at all (offline, aborted): the same generic line as an unreadable one.
      reply = readChatReply(0, undefined);
    }
    setPendingQuestion(null);
    if (reply.ok) {
      const { answer, sources } = reply;
      scrollPendingRef.current = !readerScrolledRef.current;
      setEntries((current) => [
        ...current,
        { role: "user", content: asked },
        { role: "assistant", answer, sources },
      ]);
    } else {
      // A typed question comes back, so the visitor can send it again, unless they have typed a new one meanwhile.
      if (fromField) {
        setQuestion((current) => (current === "" ? asked : current));
      }
      setError({ message: reply.message, restart: reply.restart });
    }
    fieldRef.current?.focus();
  }

  /** A chip followed in this tab closes the panel (on a phone it covers the page), keeping the conversation. */
  function follow(link: SourceLink) {
    followedRef.current = targetIdOf(link);
    setOpen(false);
  }

  /**
   * After a followed chip, focus is moved by `onOpenChangeComplete`; otherwise it goes back to the trigger (WCAG
   * 2.4.3). The dialog asks again when its popup unmounts, after the animation, so the ref is cleared only when the
   * panel opens again: cleared earlier, the second answer would send focus back to the trigger.
   */
  function finalFocus(): boolean {
    return followedRef.current === null;
  }

  function onOpenChange(isOpen: boolean) {
    setOpen(isOpen);
  }

  // However it opened (its button, the hero's, ⌘K), an open panel forgets a chip followed earlier, at once: cleared
  // only when the opening animation ended, an Escape pressed before that sent focus to the old chip's target.
  useEffect(() => {
    if (open) {
      followedRef.current = null;
    }
  }, [open]);

  /** Once the closing animation is over, the page is where the chip led: focus goes there. */
  function onOpenChangeComplete(isOpen: boolean) {
    if (!isOpen && followedRef.current !== null) {
      focusTarget(followedRef.current);
    }
  }

  /** "New conversation": nothing carries over, a question typed for the old conversation included. */
  function startOver() {
    setQuestion("");
    restart();
  }

  /** A conversation that cannot continue: the question in the field stays, ready to send in the new one. */
  function restart() {
    setEntries([]);
    setError(null);
    fieldRef.current?.focus();
  }

  /**
   * The conversation mounts again on every opening: it opens on the newest exchange, not at the top. Wheel, touch or
   * keys on it mean the visitor is reading, so an answer that arrives then leaves the scroll where they put it (the
   * flag is cleared with each question sent). Listeners, not JSX handlers: the log is not a control. Stable, so React
   * calls it only when the log mounts or unmounts, not on every render.
   */
  const attachLog = useCallback((log: HTMLDivElement | null) => {
    logRef.current = log;
    if (log === null) {
      return;
    }
    scrollToLastQuestion(log, false);
    const reading = () => {
      readerScrolledRef.current = true;
    };
    const events = ["wheel", "touchmove", "keydown"] as const;
    for (const event of events) {
      log.addEventListener(event, reading, { passive: true });
    }
    return () => {
      for (const event of events) {
        log.removeEventListener(event, reading);
      }
    };
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends; Shift+Enter is a new line; Enter while an input method composes a word is the composer's.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send(question, true);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange} onOpenChangeComplete={onOpenChangeComplete}>
      <SheetTrigger
        // Phones get the floating button instead (ChatFab): the header there has room for the name and the menu only.
        render={
          <Button
            variant="outline"
            size="sm"
            aria-keyshortcuts="Meta+K Control+K"
            className="hidden sm:inline-flex"
          />
        }
      >
        <MessageCircleIcon aria-hidden="true" />
        Ask about me
        <ShortcutHint />
      </SheetTrigger>
      <SheetContent
        side="right"
        initialFocus={fieldRef}
        finalFocus={finalFocus}
        className="gap-0 pb-[env(safe-area-inset-bottom)] data-[side=right]:h-dvh data-[side=right]:w-full data-[side=right]:sm:max-w-115"
      >
        <SheetHeader className="border-b pr-14">
          <SheetTitle>Ask about me</SheetTitle>
          {/* Hidden on phones, where the line opens the conversation instead; still the dialog's description. */}
          <SheetDescription className="hidden sm:block">{description}</SheetDescription>
        </SheetHeader>

        <div
          ref={attachLog}
          role="log"
          aria-label="Conversation"
          className="relative flex-1 overflow-y-auto p-4"
        >
          {/* The same line for sight only: assistive technology already has it as the description. */}
          <p aria-hidden="true" className="mb-4 text-sm text-muted-foreground sm:hidden">
            {description}
          </p>
          <ol className="flex flex-col gap-4 text-base">
            {entries.map((entry, index) =>
              entry.role === "user" ? (
                <li
                  key={index}
                  data-question
                  className="max-w-[85%] self-end rounded-2xl rounded-br-sm bg-muted px-3.5 py-2.5 whitespace-pre-line"
                >
                  <span className="sr-only">You: </span>
                  {entry.content}
                </li>
              ) : (
                <li key={index} className="flex flex-col gap-2.5">
                  <p className="whitespace-pre-line">
                    <span className="sr-only">Assistant: </span>
                    {entry.answer.content}
                  </p>
                  <SourceChips sources={entry.sources} onFollow={follow} />
                </li>
              ),
            )}
            {pendingQuestion !== null && (
              <li
                data-question
                className="max-w-[85%] self-end rounded-2xl rounded-br-sm bg-muted px-3.5 py-2.5 whitespace-pre-line"
              >
                <span className="sr-only">You: </span>
                {pendingQuestion}
              </li>
            )}
          </ol>
        </div>

        <div className="flex items-baseline justify-between gap-2 px-4 pb-3 text-muted-foreground">
          <p role="status">{pending ? "Thinking…" : full ? chatErrors.conversationFull : ""}</p>
          {/* Outside the status region: inside it, every tick would be read aloud. */}
          {pending && <ElapsedTime />}
        </div>

        {error && (
          <p role="alert" className="mx-4 mb-3 rounded-md border border-input px-3 py-2">
            {error.message}
          </p>
        )}

        {/* Both lines ask for a new conversation: the way to start one is right under them. */}
        {mustRestart && (
          <div className="px-4 pb-3">
            <Button type="button" variant="outline" size="sm" onClick={restart}>
              Start a new conversation
            </Button>
          </div>
        )}

        {/* Only an empty conversation offers them: gone once a question is sent, back after a new conversation. */}
        {entries.length === 0 && !pending && (
          <div className="flex flex-col gap-2 px-4 pb-3">
            <p
              id={suggestionsId}
              className="sr-only font-mono text-xs text-muted-foreground sm:not-sr-only"
            >
              Try asking
            </p>
            <div role="group" aria-labelledby={suggestionsId} className="flex flex-wrap gap-2">
              {chatSuggestions.map((suggestion) => (
                <Button
                  key={suggestion}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-auto min-h-8 max-w-full rounded-full px-3 py-1 text-left text-sm whitespace-normal"
                  onClick={() => {
                    void send(suggestion, false);
                  }}
                >
                  {suggestion}
                </Button>
              ))}
            </div>
          </div>
        )}

        <form
          className="flex flex-col gap-2 border-t p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void send(question, true);
          }}
        >
          {/* Hidden from sight, not from assistive technology: the field keeps its accessible name. */}
          <label htmlFor={fieldId} className="sr-only">
            Your question
          </label>
          <div className="flex items-end gap-2">
            <textarea
              id={fieldId}
              ref={fieldRef}
              value={question}
              onChange={(event) => {
                setQuestion(event.target.value);
              }}
              onKeyDown={onKeyDown}
              maxLength={maxQuestionLength}
              rows={2}
              placeholder="Ask about Mirel's work"
              className="h-11 min-w-0 flex-1 resize-none rounded-lg border border-input bg-background px-3 py-2 text-base placeholder:text-muted-foreground sm:h-auto"
            />
            <Button
              type="submit"
              aria-label="Send"
              className="size-11 shrink-0 rounded-lg"
              disabled={pending || full || !canAsk(question)}
            >
              <ArrowUpIcon aria-hidden="true" className="size-5" />
            </Button>
          </div>
          <div className="flex min-h-8 items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              AI answers can be wrong: check the linked sources or the timeline.
            </p>
            {entries.length > 0 && !mustRestart && (
              <Button type="button" variant="ghost" size="xs" onClick={startOver}>
                New conversation
              </Button>
            )}
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
