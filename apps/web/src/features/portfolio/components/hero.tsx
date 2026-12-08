import type { Profile } from "@mirelnan/domain";
import { cn } from "cn";
import { DownloadIcon } from "lucide-react";
import type { ReactNode } from "react";
import { ExternalLink } from "@/components/external-link";
import { buttonVariants } from "@/components/ui/button";

/** The CV PDF without the phone number, served from `public/`. */
const cvHref = "/mirel-nan-cv.pdf";

interface HeroProps {
  profile: Profile;
  /** A second action beside the CV (the chat's button), passed by the page so this component imports no feature. */
  action?: ReactNode;
  /** A card beside the hero from `lg`, under it below (job match's), passed by the page for the same reason. */
  aside?: ReactNode;
}

/**
 * The first screen: who, what, where, and the ways to get in touch. Every word comes from the profile;
 * the headline's part after " · " is the differentiator, so it gets the accent.
 */
export function Hero({ profile, action, aside }: HeroProps) {
  const [role, ...focus] = profile.headline.split(" · ");

  const hero = (
    <section aria-labelledby="hero-title" className="flex max-w-3xl flex-col gap-5">
      <p className="inline-flex items-center gap-2 self-start rounded-full bg-brand-soft px-3 py-1 text-xs font-medium text-brand">
        <span aria-hidden="true" className="size-1.5 rounded-full bg-brand" />
        {profile.availability} · {profile.location}
      </p>
      <h1 id="hero-title" className="text-display font-semibold">
        {profile.name}
      </h1>
      <p className="text-headline">
        {role}
        {focus.length > 0 && (
          <>
            {" · "}
            <span className="text-brand">{focus.join(" · ")}</span>
          </>
        )}
      </p>
      <p className="max-w-[42rem] text-prose">{profile.intro}</p>
      {/* Variant F of the design canvas: the CV and the chat as the two actions (side by side on phones), then the
          ways to get in touch as a line of links. Without the chat, the CV spans the row. */}
      <div className="flex flex-col gap-4 pt-2">
        <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-center">
          <a
            href={cvHref}
            download
            className={cn(buttonVariants({ size: "lg" }), action ? undefined : "col-span-2")}
          >
            <DownloadIcon aria-hidden="true" />
            Download CV <span className="sr-only">(PDF)</span>
          </a>
          {action}
        </div>
        <p className="text-sm text-muted-foreground">
          Get in touch:{" "}
          <a
            href={`mailto:${profile.email}`}
            className="font-medium text-foreground underline underline-offset-4"
          >
            Email
          </a>
          {" · "}
          <ExternalLink href={profile.linkedinUrl} variant="emphasis">
            LinkedIn
          </ExternalLink>
        </p>
      </div>
    </section>
  );

  // Without a card the hero is exactly as it was: one column at the reading width.
  return aside === undefined || aside === null ? (
    hero
  ) : (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] lg:items-center lg:gap-10">
      {hero}
      {/* Under the hero (below lg) the card keeps the intro's width (42rem): at the container's full width it ran past
          everything above it, its arrow far from its text (seen at 874px, 2026-12-08). */}
      <div className="max-w-2xl lg:max-w-none">{aside}</div>
    </div>
  );
}
