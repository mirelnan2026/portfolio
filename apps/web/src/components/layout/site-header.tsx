import Link from "next/link";
import type { ReactNode } from "react";
import { SectionNav } from "./section-nav";
import { ThemeToggle } from "./theme-toggle";

/**
 * Sticky header. Its height is the `--header-height` token, which globals.css also uses as the scroll
 * padding, so anchors and focused elements never end up hidden behind it (WCAG 2.4.11).
 */
export function SiteHeader({
  sections,
  pages,
  menuActions,
  actions,
}: {
  sections: readonly { id: string; label: string }[];
  /** Pages a feature adds to the navigation (job match), passed in by the root layout. */
  pages?: readonly { href: string; label: string }[];
  /** Controls a feature adds at the end of the phone menu (the chat's), passed in by the root layout. */
  menuActions?: ReactNode;
  /** Controls a feature adds to the header (the chat's button), passed in by the root layout. */
  actions?: ReactNode;
}) {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur contrast-more:bg-background">
      {/* The page sections' container (`PageSection`), padding included, so the name lines up with the content. */}
      <div className="mx-auto flex h-(--header-height) max-w-5xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="rounded-sm font-semibold tracking-tight">
          Mirel Nan
        </Link>
        <div className="flex items-center gap-2 md:gap-6">
          <SectionNav sections={sections} pages={pages} menuActions={menuActions} />
          {actions}
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
