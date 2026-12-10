"use client";

import { useEffect, useId, useRef, useState } from "react";

/**
 * The summary on a phone, before the cards: cut to four lines with "Show all" while it is longer, so the first card
 * stays near the bar. The whole text is always in the DOM (a screen reader reads all of it; the clamp is visual);
 * the button appears only when the text overflows, measured again on resize, and says whether it is open with
 * `aria-expanded`.
 */
export function ClampedSummary({ text }: { text: string }) {
  const id = useId();
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const paragraph = ref.current;
    if (paragraph === null || open) return;
    const measure = () => {
      setOverflows(paragraph.scrollHeight > paragraph.clientHeight + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(paragraph);
    return () => {
      observer.disconnect();
    };
  }, [text, open]);

  return (
    <>
      <p id={id} ref={ref} className={open ? "text-prose" : "line-clamp-4 text-prose"}>
        {text}
      </p>
      {(overflows || open) && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => {
            setOpen((value) => !value);
          }}
          className="w-fit cursor-pointer py-0.5 text-sm font-medium text-muted-foreground hover:text-foreground pointer-coarse:py-3"
        >
          {open ? "Show less" : "Show all"}
        </button>
      )}
    </>
  );
}
