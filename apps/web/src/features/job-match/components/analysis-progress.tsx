"use client";

import { LoaderCircleIcon } from "lucide-react";
import { useEffect, useId, useRef, type Ref } from "react";
import { SectionHeading } from "@/components/section-heading";
import { Button } from "@/components/ui/button";

/** Rows of the skeleton: as many as a short result, so the page does not jump much when it arrives. */
const skeletonRows = 4;

/**
 * Where the result will be, while it is made (ADR 0018, 2026-12-08): the results' heading, the route's current stage
 * in a status line, Cancel, and a skeleton of the table. Mounted once per request, it takes focus
 * on its heading, so the page scrolls here and a screen reader hears the heading and, as its description, the stage.
 */
export function AnalysisProgress({
  stageLine,
  cancelRef,
  onCancel,
}: {
  stageLine: string;
  cancelRef: Ref<HTMLButtonElement>;
  onCancel: () => void;
}) {
  const ids = useId();
  const headingId = `${ids}-heading`;
  const statusId = `${ids}-status`;
  const headingRef = useRef<HTMLDivElement>(null);

  // `focus()` alone scrolls only as far as the heading needs to be visible: below the field it landed at the bottom
  // of the screen, the skeleton and Cancel under it (seen at 874×700, 2026-12-08). The heading goes to the top instead,
  // under the sticky header (`scroll-padding-top`), smoothly only when motion is allowed (the page's CSS decides).
  // Once per request: effects run again when Next shows the page after Back (it was kept hidden in an Activity), and
  // a second focus there would pull the visitor away from where the browser put them (code review, 2026-12-08).
  const focused = useRef(false);
  useEffect(() => {
    const heading = headingRef.current;
    if (heading === null || focused.current) return;
    focused.current = true;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "start" });
  }, []);

  return (
    <section
      aria-labelledby={headingId}
      data-testid="analysis-progress"
      className="flex flex-col gap-6 border-t pt-10"
    >
      <div
        tabIndex={-1}
        ref={headingRef}
        aria-describedby={statusId}
        className="w-fit outline-offset-4"
      >
        <SectionHeading id={headingId}>Requirements and evidence</SectionHeading>
      </div>

      {/* Cancel stays put while the stage line changes length (owner, 2026-12-10: in a wrapping row it jumped between
          beside and under the line on a phone): under the line below `sm`, the line
          given two lines' height there so a stage that wraps does not push it down; at the row's end from `sm`. */}
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-4">
        {/* The route's real stages, announced as they change; the first is read with the heading. */}
        <div className="flex min-h-10 min-w-0 items-center gap-2 sm:min-h-0 sm:flex-1">
          {/* Something is moving, said without words (owner decision, 2026-12-10): decoration, since the status line
              says the stage; in the text colour, never teal; still under reduced motion. */}
          <LoaderCircleIcon
            aria-hidden="true"
            data-testid="analysis-spinner"
            className="size-4 shrink-0 motion-safe:animate-spin"
          />
          <p id={statusId} role="status" className="text-sm">
            {stageLine}
          </p>
        </div>
        {/* No elapsed seconds (owner decision, 2026-12-10): a counter at 20 s and more puts the wait first, and the
            stage line already says it is moving. */}
        <Button
          ref={cancelRef}
          type="button"
          variant="outline"
          className="h-11 shrink-0 px-5"
          onClick={onCancel}
        >
          Cancel
        </Button>
      </div>

      {/* The shape of the result to come: decoration, so assistive technology skips it. */}
      <div aria-hidden="true" className="flex flex-col gap-3">
        <div className="h-3 w-full rounded-full bg-muted motion-safe:animate-pulse" />
        {Array.from({ length: skeletonRows }, (_, row) => (
          <div
            key={row}
            className="flex items-center gap-4 rounded-xl border px-3.5 py-3 motion-safe:animate-pulse"
          >
            <div className="h-3 flex-1 rounded-full bg-muted" />
            <div className="hidden h-3 w-24 rounded-full bg-muted sm:block" />
            <div className="h-6 w-20 rounded-full bg-muted" />
          </div>
        ))}
      </div>
    </section>
  );
}
