import type { Page } from "@playwright/test";

/*
 * Checks for WCAG criteria axe cannot see, shared by the specs: each returns what failed, so a test reads
 * `expect(await …).toEqual([])` and a failure names the element.
 */

/** WCAG 1.4.12's values: what a reader's own style sheet may set without anything being lost. */
const textSpacing = `* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }
p, li, dd, td, th { margin-bottom: 2em !important; }`;

/**
 * Applies WCAG 1.4.12's text spacing, then lists the visible elements in the header and `main` whose text no longer
 * fits a box that hides overflow, plus a page that now scrolls sideways.
 */
export async function textCutBySpacing(page: Page): Promise<string[]> {
  await page.addStyleTag({ content: textSpacing });
  return page.evaluate(() => {
    const cut = [...document.querySelectorAll<HTMLElement>("header *, main *")].flatMap(
      (element) => {
        const style = getComputedStyle(element);
        const hides = [style.overflowX, style.overflowY].some(
          (value) => value === "hidden" || value === "clip",
        );
        if (!hides || element.offsetParent === null || element.classList.contains("sr-only"))
          return [];
        const over =
          element.scrollWidth > element.clientWidth + 1 ||
          element.scrollHeight > element.clientHeight + 1;
        return over ? [`${element.tagName}: ${element.textContent.trim().slice(0, 40)}`] : [];
      },
    );
    const sideways = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    return sideways > 0 ? [...cut, `page scrolls ${String(sideways)}px sideways`] : cut;
  });
}

/** Where the focus is and what is wrong with it, run in the page; "end" past the last stop. */
const CHECK = () => {
  const element = document.activeElement as HTMLElement | null;
  if (element === null || element === document.body) return "end";
  const name = `${element.tagName} "${(element.getAttribute("aria-label") ?? element.textContent).trim().slice(0, 40)}"`;
  if (
    getComputedStyle(element).outlineStyle === "none" &&
    getComputedStyle(element, "::after").outlineStyle === "none"
  )
    return `no outline: ${name}`;
  // Covered means the sticky header is what is drawn on top at the element's upper edge, not the element.
  const box = element.getBoundingClientRect();
  const x = Math.min(Math.max(box.left + box.width / 2, 0), window.innerWidth - 1);
  const y = Math.min(Math.max(box.top + 1, 0), window.innerHeight - 1);
  const top = document.elementFromPoint(x, y);
  const covered =
    top !== null && top.closest("header") !== null && element.closest("header") === null;
  return covered ? `under the header: ${name}` : null;
};

/**
 * Tabs through the page from the top (at most `limit` stops), then back with Shift+Tab, and lists every focused
 * element outside the header whose upper edge the sticky header is drawn over (WCAG 2.4.11), or that shows no outline
 * (2.4.7).
 */
export async function focusHiddenOrUnmarked(page: Page, limit = 120): Promise<string[]> {
  // Instant scrolling: with smooth scrolling the check would read the position halfway through the animation.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo(0, 0);
  });
  const found: string[] = [];
  let stops = 0;
  // Forward, then back: Tab scrolls an element in at the bottom edge, Shift+Tab at the top, under the header.
  for (const key of ["Tab", "Shift+Tab"]) {
    for (let stop = 0; stop < (key === "Tab" ? limit : stops); stop++) {
      await page.keyboard.press(key);
      const problem = await page.evaluate(CHECK);
      if (problem === "end") break;
      if (key === "Tab") stops += 1;
      if (problem !== null) found.push(`${key}: ${problem}`);
    }
  }
  return found;
}
