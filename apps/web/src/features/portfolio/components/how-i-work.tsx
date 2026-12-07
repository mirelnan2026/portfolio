import type { WorkflowStep } from "@mirelnan/domain";
import { FilePenLine, GitPullRequest, SquareTerminal, type LucideIcon } from "lucide-react";
import { Card } from "@/components/card";
import { SectionHeading } from "@/components/section-heading";

// One icon per step, by slug: decoration in the text colour (teal marks information only). A step added to the data
// without an entry here shows no icon rather than a wrong one.
const stepIcons: Partial<Record<string, LucideIcon>> = {
  specify: FilePenLine,
  implement: SquareTerminal,
  "own-the-result": GitPullRequest,
};

/** How the owner works with AI agents: the CV's sentence about it, then the steps, in order. */
export function HowIWork({ intro, steps }: { intro: string | null; steps: WorkflowStep[] }) {
  if (steps.length === 0) {
    return null;
  }

  return (
    <section id="how-i-work" aria-labelledby="how-i-work-title" className="@container">
      <SectionHeading id="how-i-work-title">How I work</SectionHeading>
      {intro !== null && <p className="mb-6 text-pretty text-prose">{intro}</p>}
      <ol className="grid gap-4 @2xl:grid-cols-3">
        {steps.map((step, index) => (
          <Card as="li" key={step.slug} className="flex flex-col gap-1.5">
            <div className="mb-1.5 flex items-center gap-3">
              <StepIcon icon={stepIcons[step.slug]} />
              {/* 16px like the other card titles; number and title one teal mono label ("3 · Own the result"). */}
              <h3 className="font-mono font-semibold text-brand">
                <span aria-hidden="true">{index + 1} · </span>
                {step.title}
              </h3>
            </div>
            <p className="text-prose">{step.body}</p>
          </Card>
        ))}
      </ol>
    </section>
  );
}

function StepIcon({ icon: Icon }: { icon: LucideIcon | undefined }) {
  if (Icon === undefined) {
    return null;
  }
  return (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-input">
      <Icon aria-hidden="true" className="size-5" />
    </span>
  );
}
