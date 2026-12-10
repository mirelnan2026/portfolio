"use client";

import { descriptionLimits } from "@mirelnan/ai";
import { useId, useReducer, useRef } from "react";
import { Button } from "@/components/ui/button";
import { requestJobMatch } from "../client";
import { AnalysisProgress } from "./analysis-progress";
import { JobMatchResult } from "./job-match-result";
import {
  blockerLines,
  earlierResultLine,
  jobMatchMessages,
  pageFailureLines,
  stageLines,
} from "../messages";
import {
  analyseBlocker,
  characterCount,
  initialJobMatchState,
  jobMatchReducer,
  showsEarlierResult,
} from "../reducer";

const maxLength = descriptionLimits.maxLength.toLocaleString("en-US");

/**
 * The job match form and what follows a request (ADR 0018): the field with its guide and counter, "Analyse the match"
 * with the reason it cannot run, Cancel and the stage while it runs, and the lines for a failure or for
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
  const progressRef = useRef<HTMLDivElement>(null);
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
    const reply = await requestJobMatch(state.text, controller.signal, {
      onStage: (stage) => {
        dispatch({ type: "stage-reached", requestId, stage });
      },
    });
    // The progress area goes with the request, and focus is usually in it (its heading, or Cancel). A new result takes
    // focus itself; anything else (a failure, text that is not a job description) is said under the buttons, so focus
    // goes back to "Analyse the match" rather than fall to the page (WCAG 2.4.3).
    const newResult = reply.ok && reply.value.outcome === "matched";
    if (!newResult && progressRef.current?.contains(document.activeElement) === true) {
      analyseRef.current?.focus();
    }
    dispatch({ type: "replied", requestId, reply });
  }

  function cancel() {
    controllerRef.current?.abort();
    dispatch({ type: "cancelled" });
    // Cancel disappears with the request: focus goes back to the button that started it, not to the page.
    analyseRef.current?.focus();
  }

  const notAJobDescription = state.status === "idle" && state.rejected !== null;

  // A new result takes focus only from where the request left it (the buttons, or the page once Cancel went away),
  // never from the field. A result that came back is not news: focus stays where the cancel or the alert left it.
  const restored = state.restored;
  const resultMayTakeFocus = () => {
    if (restored) return false;
    const active = document.activeElement;
    return active === null || active === document.body || active === analyseRef.current;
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
          Paste one job description: its requirements and responsibilities.
        </p>
        <p id={countId} className="font-mono text-xs text-muted-foreground tabular-nums">
          {characterCount(state.text).toLocaleString("en-US")} / {maxLength} characters
        </p>

        <div className="flex flex-col gap-2 pt-2">
          <div className="flex">
            <Button
              ref={analyseRef}
              type="submit"
              aria-disabled={blocker !== null}
              // An empty field: the guide under it already says what to do, so no line of its own (owner decision,
              // 2026-12-10: one instruction on the empty page); the button still says why through the guide.
              aria-describedby={
                blocker === "empty"
                  ? guideId
                  : blocker !== null && blocker !== "running"
                    ? reasonId
                    : undefined
              }
              className="h-11 px-5 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
            >
              Analyse the match
            </Button>
          </div>
          {blocker !== null && blocker !== "running" && blocker !== "empty" && (
            <p id={reasonId} className="text-sm text-muted-foreground">
              {blockerLines[blocker]}
            </p>
          )}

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
      {/* Where the result will be, with the stage and Cancel; it takes focus, so the page scrolls to it. */}
      <div ref={progressRef} className="empty:hidden">
        {analysing && (
          <AnalysisProgress
            key={state.requestId}
            stageLine={stageLines[state.stage ?? "sending"]}
            cancelRef={cancelRef}
            onCancel={cancel}
          />
        )}
      </div>
      {/* Hidden while a new analysis runs, so it is never read as the new one's; back under the alert after a failure,
          a cancel or a text that is not a job description, saying which description it answered (ADR 0018). */}
      {state.shown !== null && !analysing && (
        <JobMatchResult
          result={state.shown}
          earlierLine={
            showsEarlierResult(state) ? earlierResultLine(state.shown.analysedText) : null
          }
          mayTakeFocus={resultMayTakeFocus}
          onImportance={(index, importance) => {
            dispatch({ type: "importance-set", index, importance });
          }}
        />
      )}
    </div>
  );
}
