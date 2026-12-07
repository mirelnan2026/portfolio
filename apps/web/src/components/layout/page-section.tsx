import { cn } from "cn";
import type { ReactNode } from "react";

/**
 * The full-width background of a page section, put around it by the page: the home page alternates the tones,
 * and the section inside keeps its own id, heading and layout. Full width without `100vw`, which counts the
 * scrollbar and scrolls sideways; the content sits in the 1040px container. A section that renders nothing
 * (no data) leaves the container empty, and then the band is hidden rather than drawn as an empty stripe.
 */
export function PageSection({ tone, children }: { tone: "plain" | "band"; children: ReactNode }) {
  return (
    <div className={cn("py-14 has-[>div:empty]:hidden md:py-24", tone === "band" && "bg-band")}>
      <div className="mx-auto max-w-5xl px-4 sm:px-6">{children}</div>
    </div>
  );
}
