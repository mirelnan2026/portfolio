"use client";

import { descriptionLimits } from "@mirelnan/ai";
import { useEffect, useId, useReducer, useRef } from "react";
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
  const controllerRef = useRef<AbortController | null>(null);
  const lastRequestId = useRef(0);

  // Leaving the page cancels a request in flight: the route stops before the next model call.
  useEffect(
    () => () => {
      controllerRef.current?.abort();
    },
    [],
  );

  const blocker = analyseBlocker(state);
  const analysing = state.status === "analysing";

  async function analyse() {
    if (blocker !== null) return;
    const requestId = ++lastRequestId.current;
    const controller = new AbortController();
    controllerRef.current = controller;
    dispatch({ type: "started", requestId });
    const reply = await requestJobMatch(state.text, controller.signal);
    dispatch({ type: "replied", requestId, reply });
  }

  function cancel() {
    controllerRef.current?.abort();
    dispatch({ type: "cancelled" });
    // Cancel disappears with the request: focus goes back to the button that started it, not to the page.
    analyseRef.current?.focus();
  }

  const notAJobDescription =
    state.status === "idle" && state.shown?.outcome === "not-a-job-description";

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
              <Button type="button" variant="outline" className="h-11 px-5" onClick={cancel}>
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
      {/* Kept while a new analysis runs (marked busy) and under an alert after a failure (ADR 0018). */}
      {state.shown?.outcome === "matched" && (
        <JobMatchResult
          result={state.shown}
          busy={analysing}
          onImportance={(index, importance) => {
            dispatch({ type: "importance-set", index, importance });
          }}
        />
      )}
    </div>
  );
}
