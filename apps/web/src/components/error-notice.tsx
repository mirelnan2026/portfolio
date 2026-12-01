"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { cn } from "cn";
import { Button, buttonVariants } from "@/components/ui/button";

/**
 * What both error pages show: what happened, a way to try again and a way home. No error message, digest or stack:
 * the visitor cannot act on them, and the server already reports its own errors (ADR 0014).
 */
export function ErrorNotice({
  retry,
  fullReload = false,
}: {
  /** Next's `retry`: fetches and renders the broken part again. */
  retry: () => void;
  /** A plain link that reloads the page, for when the root layout itself failed (`global-error`). */
  fullReload?: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);

  // The content that held the focus is gone: start the reader at the heading, so a screen reader announces it.
  useEffect(() => {
    heading.current?.focus();
  }, []);

  const home = cn(buttonVariants({ variant: "outline" }));
  return (
    <div className="mx-auto flex max-w-5xl flex-col items-start gap-4 px-4 py-24 sm:px-6">
      <h1 ref={heading} tabIndex={-1} className="text-headline font-semibold">
        Something went wrong
      </h1>
      <p className="text-muted-foreground">
        This page could not be shown. Try again, or go back to the portfolio.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button onClick={retry}>Try again</Button>
        {fullReload ? (
          // eslint-disable-next-line @next/next/no-html-link-for-pages -- a full load rebuilds the broken layout
          <a href="/" className={home}>
            Back to the portfolio
          </a>
        ) : (
          <Link href="/" className={home}>
            Back to the portfolio
          </Link>
        )}
      </div>
    </div>
  );
}
