import { ArrowRightIcon, ListChecksIcon } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/card";

/**
 * The home page's way into job match: a card beside the hero (under it on phones). The title is the one link,
 * stretched over the whole card, so the card is one target with one name, "Match me to your role", the name the page
 * uses everywhere. The icon and the arrow are decoration, in the text colour: teal marks information only.
 */
export function JobMatchCard() {
  return (
    <Card as="aside" aria-labelledby="job-match-card-title" className="relative flex gap-3.5">
      <span
        aria-hidden="true"
        className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-input"
      >
        <ListChecksIcon className="size-4.5" />
      </span>
      <div className="flex flex-col gap-0.5">
        <h2 id="job-match-card-title" className="text-base font-semibold">
          <Link
            href="/job-match"
            className="underline-offset-4 outline-none after:absolute after:inset-0 after:rounded-xl hover:underline focus-visible:underline focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring focus-visible:after:outline-solid"
          >
            Match me to your role
          </Link>
        </h2>
        <p className="text-sm text-muted-foreground">
          Paste a job description: each requirement gets the evidence from the CV and how well it
          matches.
        </p>
      </div>
      <ArrowRightIcon aria-hidden="true" className="size-4 shrink-0 self-center" />
    </Card>
  );
}
