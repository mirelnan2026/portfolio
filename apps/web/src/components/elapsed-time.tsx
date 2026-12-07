"use client";

import { useEffect, useState } from "react";
import { formatElapsed } from "@/lib/format-elapsed";

/**
 * How long the question has been waiting, updated every tenth of a second. Mounted for each question, so it starts
 * at zero, and unmounted with the answer. Hidden from assistive technology: the status region says what is happening once.
 */
export function ElapsedTime() {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const startedAt = performance.now();
    const timer = setInterval(() => {
      setElapsed(performance.now() - startedAt);
    }, 100);
    return () => {
      clearInterval(timer);
    };
  }, []);

  return (
    <span aria-hidden="true" className="font-mono text-xs tabular-nums">
      {formatElapsed(elapsed)}
    </span>
  );
}
