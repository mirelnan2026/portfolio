"use client";

import { descriptionLimits } from "@mirelnan/ai";
import { useId, useReducer, useRef } from "react";
import { ElapsedTime } from "@/components/elapsed-time";
import { Button } from "@/components/ui/button";
import { requestJobMatch } from "../client";
import { JobMatchResult } from "./job-match-result";
import { blockerLines, jobMatchMessages, pageFailureLines } from "../messages";
import { analyseBlocker, characterCount, initialJobMatchState, jobMatchReducer } from "../reducer";

const maxLength = descriptionLimits.maxLength.toLocaleString("en-US");

/**
 * The job match form and what follows a request (ADR 0018): the field with its guide and counter, "Analyse the match"
 * with the reason it cannot run, Cancel and the elapsed seconds while it runs, and the lines for a failure or for
 * text that is not a job description. State lives in `jobMatchReducer`; this component only sends the request.
 */
export function JobMatchPanel() {
  const [state, dispatch] = useReducer(jobMatchReducer, initialJobMatchState);
  const ids = useId();
  const fieldId = `${ids}-description`;
  const guideId = `${ids}-guide`;
  const countId = `${ids}-count`;
  const reasonId = `${ids}-reason`;
  const analyseRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const lastRequestId = useRef(0);

  // Leaving the page does not cancel a request: Next keeps the page hidden (an Activity, whose hiding runs effect
  // cleanups), so the reply still lands and Back shows it; an abort there spent the call for nothing, silently.
  // Closing or reloading the tab ends the request in the browser; Cancel is the one way to stop it here.

  const blocker = analyseBlocker(state);
  const analysing = state.status === "analysing";

  async function analyse() {
    if (blocker !== null) return;
    const requestId = ++lastRequestId.current;
    const controller = new AbortController();
    controllerRef.current = controller;
    dispatch({ type: "started", requestId });
    const reply = await requestJobMatch(state.text, controller.signal);
    // Cancel disappears with the request: a keyboard user on it would be left on the page itself (WCAG 2.4.3).
    if (document.activeElement === cancelRef.current) analyseRef.current?.focus();
    dispatch({ type: "replied", requestId, reply });
  }

  function cancel() {
    controllerRef.current?.abort();
    dispatch({ type: "cancelled" });
    // Cancel disappears with the request: focus goes back to the button that started it, not to the page.
    analyseRef.current?.focus();
  }

  const notAJobDescription = state.status === "idle" && state.rejected !== null;

  // A result takes focus only from where the request left it (the buttons, or the page once Cancel went away), never
  // from the field or an importance the visitor went back to while waiting.
  const resultMayTakeFocus = () => {
    const active = document.activeElement;
    return (
      active === null ||
      active === document.body ||
      active === analyseRef.current ||
      active === cancelRef.current
    );
  };

  return (
    <div className="flex flex-col gap-10">
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void analyse();
        }}
      >
        <label htmlFor={fieldId} className="text-sm font-medium">
          Job description
        </label>
        <textarea
          id={fieldId}
          value={state.text}
          onChange={(event) => {
            dispatch({ type: "edited", text: event.target.value });
          }}
          rows={8}
          aria-describedby={`${guideId} ${countId}`}
          className="min-h-40 w-full resize-y rounded-xl border border-input bg-background px-3.5 py-3 text-base"
        />
        <p id={guideId} className="text-sm text-muted-foreground">
          Paste one job description: its requirements and responsibilities. Leave out the company
          presentation, the benefits and the page&apos;s menus.
        </p>
        <p id={countId} className="font-mono text-xs text-muted-foreground tabular-nums">
          {characterCount(state.text).toLocaleString("en-US")} / {maxLength} characters
        </p>

        <div className="flex flex-col gap-2 pt-2">
          <div className="grid grid-cols-2 gap-3 sm:flex">
            <Button
              ref={analyseRef}
              type="submit"
              aria-disabled={blocker !== null}
              aria-describedby={blocker !== null && blocker !== "running" ? reasonId : undefined}
              className="h-11 px-5 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
            >
              Analyse the match
            </Button>
            {analysing && (
              <Button
                ref={cancelRef}
                type="button"
                variant="outline"
                className="h-11 px-5"
                onClick={cancel}
              >
                Cancel
              </Button>
            )}
          </div>
          {blocker !== null && blocker !== "running" && (
            <p id={reasonId} className="text-sm text-muted-foreground">
              {blockerLines[blocker]}
            </p>
          )}

          <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground sm:justify-start">
            {/* Always in the page, so the line is announced when it appears; one line, since the route is one request. */}
            <p role="status">{analysing ? "Analysing the description…" : ""}</p>
            {/* Outside the status region: inside it, every tick would be read aloud. */}
            {analysing && <ElapsedTime key={state.requestId} />}
          </div>

          {state.status === "failed" && (
            <p role="alert" className="rounded-xl border border-input px-3.5 py-3 text-sm">
              {pageFailureLines[state.failure]}
            </p>
          )}
          {notAJobDescription && (
            <p role="alert" className="rounded-xl border border-input px-3.5 py-3 text-sm">
              {jobMatchMessages.notAJobDescription}
            </p>
          )}
        </div>
      </form>
      {/* Kept while a new analysis runs (marked busy), and under the alert after a failure or a text that is not a job
          description (ADR 0018). */}
      {state.shown !== null && (
        <JobMatchResult
          result={state.shown}
          busy={analysing}
          mayTakeFocus={resultMayTakeFocus}
          onImportance={(index, importance) => {
            dispatch({ type: "importance-set", index, importance });
          }}
        />
      )}
    </div>
  );
}
