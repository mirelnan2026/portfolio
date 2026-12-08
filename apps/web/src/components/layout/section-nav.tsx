"use client";

import { MenuIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

interface Section {
  id: string;
  label: string;
}

/** A page of its own (job match), listed after the sections. */
interface PageLink {
  href: string;
  label: string;
}

/**
 * Runs an action once the menu sheet has closed, for a control a feature puts in it (the chat's "Ask about me"): a
 * dialog opened while the sheet is still closing would lose focus to the sheet's trigger. Outside the sheet the action
 * runs at once.
 */
const MenuActionContext = createContext<(action: () => void) => void>((action) => {
  action();
});

export function useAfterMenuCloses(): (action: () => void) => void {
  return useContext(MenuActionContext);
}

/** The look of every item in the navigation, links and the menu's own controls alike. */
export const navItemClass = cn(
  "rounded-sm text-muted-foreground underline decoration-transparent decoration-2 underline-offset-8 transition-[color,text-decoration-color] duration-300 ease-out hover:text-foreground motion-reduce:transition-none pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center",
  "aria-[current]:text-foreground aria-[current]:decoration-brand",
);

/**
 * The links to the page's sections: inline from `md` (from `lg` with a page link), in a sheet below it. The
 * current section is marked with `aria-current="location"`, a teal underline and the text colour, so it is not
 * shown by colour alone.
 * Links point at "/#id", so they also work from another page (job match, the 404). A page of its own comes last (in the sheet,
 * after a rule) and is marked `aria-current="page"` while it is open, with the same underline.
 */
export function SectionNav({
  sections,
  pages = [],
  menuActions,
}: {
  sections: readonly Section[];
  /** Pages a feature adds (job match), passed by the root layout: this component imports no feature. */
  pages?: readonly PageLink[];
  /**
   * Controls a feature adds at the end of the menu sheet, below `sm` only, where the header has no room for them
   * (the chat's "Ask about me"); they use `useAfterMenuCloses` to act once the sheet has closed.
   */
  menuActions?: ReactNode;
}) {
  const pathname = usePathname();
  const [active, setActive] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  // A pressed link wins until the reader scrolls on their own: the last sections are too short to reach the
  // top, so the position alone would mark the one below the link that was pressed.
  const pressed = useRef<string | null>(null);
  const afterClose = useRef<(() => void) | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // The sections are server HTML outside this tree, so they are found by id once; an IntersectionObserver then
  // reports which of them cross a band just under the sticky header, with no layout reads while scrolling.
  useEffect(() => {
    const root = getComputedStyle(document.documentElement);
    const header = parseFloat(root.getPropertyValue("--header-height")) * parseFloat(root.fontSize);
    const visible = new Set<string>();
    let atEnd = false;
    const update = () => {
      const current = atEnd ? sections.at(-1) : sections.find(({ id }) => visible.has(id));
      setActive(pressed.current ?? current?.id ?? null);
    };

    // The band runs from the bottom of the header to 45% down the screen; the first section in it is current.
    const band = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        update();
      },
      { rootMargin: `-${String(header)}px 0px -55% 0px` },
    );
    // A short last section never reaches the band: once half of the footer is in view, it is the current one.
    const end = new IntersectionObserver(
      ([entry]) => {
        atEnd = (entry?.intersectionRatio ?? 0) >= 0.5;
        update();
      },
      { threshold: [0, 0.5, 1] },
    );
    for (const { id } of sections) {
      const section = document.getElementById(id);
      if (section !== null) band.observe(section);
    }
    const footer = document.getElementById("contact");
    if (footer !== null) end.observe(footer);

    const release = () => {
      pressed.current = null;
    };
    for (const type of ["wheel", "touchmove", "keydown"] as const) {
      window.addEventListener(type, release, { passive: true });
    }
    return () => {
      band.disconnect();
      end.disconnect();
      for (const type of ["wheel", "touchmove", "keydown"] as const) {
        window.removeEventListener(type, release);
      }
    };
  }, [sections]);

  // The sections are the home page's: elsewhere (job match, the 404) none is current. The footer alone, in view on a
  // short page, marked the last one there (found 2026-12-08); after a navigation the home page is only hidden, so its
  // sections are still in the document and cannot tell.
  const current = pathname === "/" ? active : null;

  // On the home page a section link is a plain anchor (the browser scrolls, smoothly when motion is allowed). Elsewhere
  // it is a Next `Link`: a plain anchor to "/#id" loads the whole site again, and on job match that lost the result and
  // the chat's conversation (code review, 2026-12-08).
  const SectionLink = pathname === "/" ? "a" : Link;
  const links = (onNavigate?: () => void) =>
    sections.map(({ id, label }) => (
      <li key={id}>
        <SectionLink
          href={`/#${id}`}
          aria-current={current === id ? "location" : undefined}
          onClick={() => {
            pressed.current = id;
            setActive(id);
            onNavigate?.();
          }}
          className={navItemClass}
        >
          {label}
        </SectionLink>
      </li>
    ));

  const pageLinks = (onNavigate?: () => void) =>
    pages.map(({ href, label }) => (
      <li key={href}>
        <Link
          href={href}
          aria-current={pathname === href ? "page" : undefined}
          onClick={onNavigate}
          className={navItemClass}
        >
          {label}
        </Link>
      </li>
    ));

  // With a page link the inline row no longer fits at 768px (measured, 2026-12-08): it starts at `lg`, the sheet
  // covers below. Whole class names, so Tailwind finds them.
  const wide = pages.length > 0;

  return (
    <>
      <nav
        aria-label="Sections"
        className={wide ? "hidden lg:flex lg:items-center lg:gap-5" : "hidden md:block"}
      >
        <ul className="flex items-center gap-5 text-sm">{links()}</ul>
        {/* A page is not a section: a thin rule sets the page links apart, as the rule in the sheet does. Decoration
            only, so it is hidden from assistive technology (the links keep their names and the list its count). */}
        {wide && (
          <>
            <span aria-hidden="true" className="h-4 border-l" />
            <ul className="flex items-center gap-5 text-sm">{pageLinks()}</ul>
          </>
        )}
      </nav>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        onOpenChangeComplete={(isOpen) => {
          if (isOpen) return;
          const action = afterClose.current;
          afterClose.current = null;
          if (action === null) return;
          // Focus is put back on the trigger first, so a dialog the action opens returns it there when it closes.
          triggerRef.current?.focus();
          action();
        }}
      >
        <SheetTrigger
          render={
            <Button
              ref={triggerRef}
              variant="ghost"
              size="icon"
              aria-label="Menu"
              className={wide ? "lg:hidden" : "md:hidden"}
            />
          }
        >
          <MenuIcon aria-hidden />
        </SheetTrigger>
        <SheetContent side="right" className="p-6">
          <SheetTitle>
            {pages.length > 0 || menuActions !== undefined ? "Menu" : "Sections"}
          </SheetTitle>
          <nav aria-label="Sections">
            <ul className="flex flex-col gap-4 text-base">
              {links(() => {
                setOpen(false);
              })}
            </ul>
            {(pages.length > 0 || menuActions !== undefined) && (
              <>
                {/* With no page link the rule would only head the chat's item, which is hidden from `sm`. */}
                <hr className={cn("my-5", pages.length === 0 && "sm:hidden")} />
                <ul className="flex flex-col gap-4 text-base">
                  {pageLinks(() => {
                    setOpen(false);
                  })}
                  {menuActions !== undefined && (
                    // A list item like the page links, hidden from `sm`, where the header shows the same control.
                    <li className="sm:hidden">
                      <MenuActionContext
                        value={(action) => {
                          afterClose.current = action;
                          setOpen(false);
                        }}
                      >
                        {menuActions}
                      </MenuActionContext>
                    </li>
                  )}
                </ul>
              </>
            )}
          </nav>
        </SheetContent>
      </Sheet>
    </>
  );
}
