import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { focusHiddenOrUnmarked, textCutBySpacing } from "./a11y-checks";

/** The chat's own button: in the header from `sm` up, floating at the bottom right on phones (variant F). */
function chatButton(page: Page) {
  const phone = (page.viewportSize()?.width ?? 1280) < 640;
  return phone
    ? // Last in the page: after the hero's button of the same name.
      page.getByRole("button", { name: "Ask about me" }).last()
    : page.getByRole("banner").getByRole("button", { name: "Ask about me" });
}

/** The WCAG 2.0, 2.1 and 2.2 rules at levels A and AA. */
const wcagAA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/**
 * Every page, plus states that show hidden content: a selected skill opens its panel and "Earlier experience";
 * one used only in a personal project (`nextjs`) opens "Show all" and lists the project.
 */
const pages = [
  "/",
  "/?skill=php",
  "/?skill=nextjs",
  "/accessibility",
  "/job-match",
  "/mcp",
  "/no-such-page",
];

for (const path of pages) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`${path} meets WCAG 2.2 AA in ${colorScheme}`, async ({ page }) => {
      // Reduced motion: axe reads the page at rest. `?skill=` scrolls smoothly to the skill and the header's current
      // link fades its colour over 300ms; a colour read mid-transition failed `/?skill=php` in dark twice in full
      // runs (2026-12-08), never when the test ran alone.
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await page.goto(path);
      const { violations } = await new AxeBuilder({ page }).withTags(wcagAA).analyze();
      // Rule ids and the elements they hit, so a failure says what to fix.
      expect(
        violations.map((violation) => ({
          rule: violation.id,
          elements: violation.nodes.map((node) => node.target.join(" ")),
        })),
      ).toEqual([]);
    });
  }
}

// What axe cannot see: text spacing (1.4.12) and focus under the sticky header or without an outline (2.4.11, 2.4.7).
for (const path of ["/", "/accessibility", "/job-match", "/mcp"]) {
  test(`${path} keeps every text whole with WCAG text spacing`, async ({ page }) => {
    await page.goto(path);
    expect(await textCutBySpacing(page)).toEqual([]);
  });

  test(`${path} never hides the focus under the header`, async ({ page }) => {
    await page.goto(path);
    expect(await focusHiddenOrUnmarked(page)).toEqual([]);
  });
}

/** The answer the faked `/api/chat` gives, with its source chips (ADR 0016), so axe checks the list and its links. */
const answered = {
  status: 200,
  json: {
    answer: {
      role: "assistant",
      conversationId: "3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f",
      content: "Mirel's most recent role was Senior Frontend Engineer at JWP Connatix.",
      tools: ["list_experiences"],
      position: 1,
      issuedAt: "2026-11-26T10:00:00.000Z",
      expiresAt: "2026-11-26T10:15:00.000Z",
      signature: "a".repeat(64),
    },
    sources: [
      {
        label: "JWP Connatix · Senior Frontend Engineer (Angular, React)",
        href: "/#experience-jwp-connatix",
      },
      { label: "Angular", href: "/?skill=angular#skills" },
    ],
  },
};

/**
 * The chat panel's states, each checked by axe: open and empty, with an answer and its sources, with an error, and
 * with a conversation that can no longer continue (its line and the button to start a new one). Each state is the
 * replies to one question after another. `/api/chat` is faked (see chat.spec.ts), so the check needs no API key.
 * Needs a build with CHAT_ENABLED=true.
 */
const chatStates = {
  open: { replies: [], shows: null },
  answered: { replies: [answered], shows: "most recent role" },
  error: {
    replies: [{ status: 429, json: { error: "Too many requests. Try again later." } }],
    shows: "Too many requests",
  },
  ended: {
    replies: [
      answered,
      {
        status: 400,
        json: { error: "This conversation can no longer continue. Start a new one." },
      },
    ],
    shows: "can no longer continue",
  },
};

for (const [state, { replies, shows }] of Object.entries(chatStates)) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`the chat panel (${state}) meets WCAG 2.2 AA in ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      let calls = 0;
      await page.route("**/api/chat", (route) => route.fulfill(replies[calls++] ?? answered));
      await page.goto("/");
      await chatButton(page).click();
      const dialog = page.getByRole("dialog", { name: "Ask about me" });
      await expect(dialog).toBeVisible();
      for (const _reply of replies) {
        await dialog.getByRole("textbox", { name: "Your question" }).fill("Where does Mirel work?");
        await dialog.getByRole("button", { name: "Send" }).click();
        await expect(dialog.getByRole("status")).toHaveText("");
      }
      if (shows !== null) {
        await expect(dialog).toContainText(shows);
      }
      const { violations } = await new AxeBuilder({ page }).withTags(wcagAA).analyze();
      expect(
        violations.map((violation) => ({
          rule: violation.id,
          elements: violation.nodes.map((node) => node.target.join(" ")),
        })),
      ).toEqual([]);
    });
  }
}

/**
 * The two error pages, made to appear by the test hook (`?e2e-error=…`, built only with E2E_ERROR_PAGES=true):
 * error.tsx inside the site's header and footer, global-error.tsx as its own document.
 */
for (const boundary of ["page", "global"] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`the ${boundary} error page meets WCAG 2.2 AA in ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto(`/?e2e-error=${boundary}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Something went wrong");
      // global-error brings its own theme provider: without it, "dark" would check the light colours again.
      if (colorScheme === "dark") {
        await expect(page.locator("html")).toHaveClass(/\bdark\b/);
      }
      const { violations } = await new AxeBuilder({ page }).withTags(wcagAA).analyze();
      expect(
        violations.map((violation) => ({
          rule: violation.id,
          elements: violation.nodes.map((node) => node.target.join(" ")),
        })),
      ).toEqual([]);
    });
  }
}
