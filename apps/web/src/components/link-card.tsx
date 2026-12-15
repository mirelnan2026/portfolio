import { ArrowRightIcon, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useId } from "react";
import { Card } from "./card";
import { ExternalLink } from "./external-link";

/**
 * A way into one of the site's own pages from the home page (job match beside the hero, the MCP server's page in
 * How I work): an icon, a title and a line saying what the page does. The title is the one link, stretched over the
 * whole card, so the card is one target with one name. The icon and the arrow are decoration, in the text colour:
 * teal marks information only. A link to another site (`external`) opens in a new tab through `ExternalLink`, whose ↗
 * after the title replaces the arrow. The heading level follows the place (`h2` beside the hero, `h3` under a section's title).
 */
export function LinkCard({
  href,
  title,
  description,
  icon: Icon,
  headingLevel,
  external = false,
}: {
  href: string;
  title: string;
  description: string;
  icon: LucideIcon;
  headingLevel: 2 | 3;
  external?: boolean;
}) {
  const titleId = useId();
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <Card as="aside" aria-labelledby={titleId} className="relative flex gap-3.5">
      <span
        aria-hidden="true"
        className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-input"
      >
        <Icon className="size-4.5" />
      </span>
      <div className="flex flex-1 flex-col gap-0.5">
        <Heading id={titleId} className="text-base font-semibold">
          {external ? (
            <ExternalLink href={href} variant="card">
              {title}
            </ExternalLink>
          ) : (
            <Link
              href={href}
              className="underline-offset-4 outline-none after:absolute after:inset-0 after:rounded-xl hover:underline focus-visible:underline focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring focus-visible:after:outline-solid"
            >
              {title}
            </Link>
          )}
        </Heading>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {!external && <ArrowRightIcon aria-hidden="true" className="size-4 shrink-0 self-center" />}
    </Card>
  );
}
