import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";
import { jobMatchMessages } from "@/features/job-match/messages";

/**
 * The job match page, against the production build with JOB_MATCH_ENABLED=true (CI and previews). `/api/job-match`
 * is replaced by a fake in every test: the page is under test, never the model, so CI needs no key and spends nothing.
 */

const wcagAA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** A description long enough to analyse (over 200 characters). */
const description = [
  "Senior Frontend Engineer, remote in the EU.",
  "Requirements: 5+ years with React and TypeScript.",
  "Experience building and maintaining a design system. Comfortable with CI/CD.",
  "Must be authorised to work in the EU. Nice to have: Kubernetes.",
].join(" ");

const matched = {
  outcome: "matched",
  atLimit: false,
  rows: [
    {
      text: "CI/CD",
      kind: "practice",
      importance: "required",
      minMonths: null,
      match: "strong",
      years: null,
      evidence: [],
    },
  ],
  forInterview: [],
};

interface Reply {
  status: number;
  json: unknown;
}

/**
 * Answers every analysis with `reply` (or holds it until `release` is called, for the running state), and records
 * the bodies the page sent.
 */
async function fakeJobMatch(page: Page, reply: Reply | "hold") {
  const sent: unknown[] = [];
  let release: (answer: Reply) => void = () => undefined;
  const held = new Promise<Reply>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/job-match", async (route: Route) => {
    sent.push(route.request().postDataJSON());
    const answer = reply === "hold" ? await held : reply;
    // A cancelled request is gone by the time it is released: nothing left to answer.
    await route.fulfill({ status: answer.status, json: answer.json }).catch(() => undefined);
  });
  return {
    sent,
    release: (answer: Reply) => {
      release(answer);
    },
  };
}

/** The page's own regions: Next adds a route announcer (`role="alert"`) outside `main`. */
const main = (page: Page) => page.getByRole("main");
const field = (page: Page) => page.getByRole("textbox", { name: "Job description" });
const analyse = (page: Page) => page.getByRole("button", { name: "Analyse the match" });

/** Runs axe on the state on screen, in both themes. */
async function expectNoViolations(page: Page) {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    const { violations } = await new AxeBuilder({ page }).withTags(wcagAA).analyze();
    // Rule ids and the elements they hit, so a failure says what to fix.
    expect(
      violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) })),
      colorScheme,
    ).toEqual([]);
  }
}

test.beforeEach(async ({ page }) => {
  await page.goto("/job-match");
});

test("the page has one h1 and the field is described by the guide and the counter", async ({
  page,
}) => {
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Match me to your role");
  await expect(field(page)).toHaveAccessibleDescription(
    "Paste one job description: its requirements and responsibilities. Leave out the company presentation, the benefits and the page's menus. 0 / 10,000 characters",
  );
});

test("says why it cannot analyse yet, and sends nothing", async ({ page }) => {
  const { sent } = await fakeJobMatch(page, { status: 200, json: matched });
  await expect(analyse(page)).toHaveAttribute("aria-disabled", "true");
  await expect(analyse(page)).toHaveAccessibleDescription("Paste a job description to analyse it.");

  await field(page).fill("React and TypeScript.");
  await expect(page.getByText("21 / 10,000 characters")).toBeVisible();
  await expect(analyse(page)).toHaveAccessibleDescription(
    "Paste at least 200 characters to analyse.",
  );
  // `aria-disabled` keeps it focusable and clickable; Playwright waits for an enabled control unless forced.
  await analyse(page).click({ force: true });
  await analyse(page).press("Enter");
  await expect(main(page).getByRole("status")).toHaveText("");
  expect(sent).toEqual([]);
});

test("counts the cleaned text, as the route does", async ({ page }) => {
  await field(page).fill(`  React\u200B and TypeScript.  \n`);
  await expect(page.getByText("21 / 10,000 characters")).toBeVisible();
});

test("sends the description and says it is running, then cancels back to the form", async ({
  page,
}) => {
  const { sent } = await fakeJobMatch(page, "hold");
  await field(page).fill(description);
  await expect(analyse(page)).not.toHaveAttribute("aria-disabled", "true");
  await analyse(page).click();

  await expect(main(page).getByRole("status")).toHaveText("Analysing the description…");
  expect(sent).toEqual([{ description }]);
  await expectNoViolations(page);

  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(main(page).getByRole("status")).toHaveText("");
  await expect(page.getByRole("button", { name: "Cancel" })).toHaveCount(0);
  await expect(analyse(page)).toBeFocused();
  await expect(main(page).getByRole("alert")).toHaveCount(0);
});

test("shows the route's line for a failure, and lets the same text be analysed again", async ({
  page,
}) => {
  await fakeJobMatch(page, { status: 429, json: { error: jobMatchMessages.tooFast } });
  await field(page).fill(description);
  await analyse(page).click();

  await expect(main(page).getByRole("alert")).toHaveText(jobMatchMessages.tooFast);
  await expect(analyse(page)).not.toHaveAttribute("aria-disabled", "true");
  await expectNoViolations(page);
});

test("shows one generic line for a response it cannot read", async ({ page }) => {
  await fakeJobMatch(page, { status: 500, json: { stack: "Error at handler.ts:12" } });
  await field(page).fill(description);
  await analyse(page).click();
  await expect(main(page).getByRole("alert")).toHaveText(jobMatchMessages.unavailable);
});

test("says when the text is not a job description, and does not analyse it twice", async ({
  page,
}) => {
  await fakeJobMatch(page, { status: 200, json: { outcome: "not-a-job-description" } });
  await field(page).fill(description);
  await analyse(page).click();

  await expect(main(page).getByRole("alert")).toHaveText(jobMatchMessages.notAJobDescription);
  await expect(analyse(page)).toHaveAccessibleDescription(
    "Already analysed: change the text to analyse it again.",
  );
  await expectNoViolations(page);

  await field(page).press("End");
  await field(page).pressSequentially(" Remote.");
  await expect(analyse(page)).not.toHaveAttribute("aria-disabled", "true");
});

test("a matched result blocks the same text, whatever the spacing", async ({ page }) => {
  await fakeJobMatch(page, { status: 200, json: matched });
  await field(page).fill(description);
  await analyse(page).click();

  await expect(analyse(page)).toHaveAccessibleDescription(
    "Already analysed: change the text to analyse it again.",
  );
  await field(page).fill(`\n${description}   `);
  await expect(analyse(page)).toHaveAttribute("aria-disabled", "true");
});

test("works with the keyboard alone", async ({ page }) => {
  const { sent } = await fakeJobMatch(page, "hold");
  await field(page).focus();
  await page.keyboard.insertText(description);
  await page.keyboard.press("Tab");
  await expect(analyse(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(main(page).getByRole("status")).toHaveText("Analysing the description…");
  expect(sent).toHaveLength(1);
});

test("the sitemap lists the page while job match is on", async ({ request }) => {
  expect(await (await request.get("/sitemap.xml")).text()).toContain(
    "https://mirelnan.dev/job-match",
  );
});

/** A requirement as the route returns it; evidence comes with the table (step 7b). */
const requirement = (
  text: string,
  match: "strong" | "partial" | "missing",
  importance: "required" | "nice-to-have" = "required",
  years: { asked: number; shown: number | null } | null = null,
) => ({
  text,
  kind: "technology",
  importance,
  minMonths: years?.asked ?? null,
  match,
  years,
  evidence: [],
});

/** The mock's example: 14 of 17 points, Most. */
const mockResult = {
  outcome: "matched",
  atLimit: false,
  rows: [
    requirement("Building and maintaining a design system", "strong"),
    requirement("5+ years of TypeScript", "strong", "required", { asked: 60, shown: 96 }),
    requirement("CI/CD", "strong"),
    requirement("5+ years of React", "partial", "required", { asked: 60, shown: 48 }),
    requirement("Kubernetes", "missing", "nice-to-have"),
  ],
  forInterview: [
    { text: "Authorisation to work in the EU", kind: "logistics", importance: "required" },
  ],
};

async function analyseWith(page: Page, json: unknown) {
  await fakeJobMatch(page, { status: 200, json });
  await field(page).fill(description);
  await analyse(page).click();
}

test.describe("a matched result", () => {
  test("shows the coverage and the summary, and moves focus to the results", async ({ page }) => {
    await analyseWith(page, mockResult);
    const results = page.getByRole("heading", { name: "Requirements and evidence" });
    await expect(page.locator(":focus")).toContainText("Requirements and evidence");
    await expect(results).toBeVisible();
    await expect(main(page).getByText("of what matters to you is in the CV")).toHaveText(
      "Most of what matters to you is in the CV",
    );
    await expect(page.getByTestId("coverage-bar").locator("[data-segment]")).toHaveCount(2);
    await expect(
      page.getByRole("heading", { name: "Summary" }).locator("xpath=../following-sibling::p[1]"),
    ).toHaveText(
      "The CV strongly covers 3 of the 4 most important requirements: Building and maintaining a design system, 5+ years of TypeScript and CI/CD. It falls short on 5+ years of React, showing fewer than the 5 years asked. Kubernetes is not in the CV, but marked as less important. Authorisation to work in the EU is left for the interview, since a CV cannot show it.",
    );
  });

  test("explains the calculation with each requirement's points and the total", async ({
    page,
  }) => {
    await analyseWith(page, mockResult);
    await main(page).locator("summary", { hasText: "How it is calculated" }).click();
    const table = main(page).getByRole("table", { name: "Points per requirement" });
    await expect(table.getByRole("row", { name: "5+ years of React" })).toHaveText(
      "5+ years of React42",
    );
    await expect(table.getByRole("row", { name: "Total" })).toHaveText("Total1714");
    await expectNoViolations(page);
  });

  test("keeps the result, marked busy, while a new analysis runs and after it fails", async ({
    page,
  }) => {
    let calls = 0;
    await page.route("**/api/job-match", async (route) => {
      calls += 1;
      await route.fulfill(
        calls === 1
          ? { status: 200, json: mockResult }
          : { status: 503, json: { error: jobMatchMessages.unavailable } },
      );
    });
    await field(page).fill(description);
    await analyse(page).click();
    await expect(page.getByRole("heading", { name: "Summary" })).toBeVisible();

    await field(page).fill(`${description} Remote.`);
    await analyse(page).click();
    await expect(main(page).getByRole("alert")).toHaveText(jobMatchMessages.unavailable);
    await expect(page.getByRole("heading", { name: "Requirements and evidence" })).toBeVisible();
    await expectNoViolations(page);
  });

  test("marks the old result busy while the new one runs", async ({ page }) => {
    let calls = 0;
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/job-match", async (route) => {
      calls += 1;
      if (calls > 1) await held;
      await route.fulfill({ status: 200, json: mockResult });
    });
    await field(page).fill(description);
    await analyse(page).click();
    await expect(page.locator("[aria-busy]")).toHaveAttribute("aria-busy", "false");
    await field(page).fill(`${description} Remote.`);
    await analyse(page).click();
    await expect(page.locator("[aria-busy]")).toHaveAttribute("aria-busy", "true");
    release();
    await expect(page.locator("[aria-busy]")).toHaveAttribute("aria-busy", "false");
  });

  test("says when only the first 40 requirements were analysed", async ({ page }) => {
    await analyseWith(page, { ...mockResult, atLimit: true });
    await expect(
      main(page).getByText(/^Only the first 40 requirements were analysed/),
    ).toBeVisible();
  });

  test("draws a small Partial segment at least 4px wide", async ({ page }) => {
    const rows = [
      ...Array.from({ length: 39 }, (_, index) => requirement(`Skill ${String(index)}`, "strong")),
      requirement("GraphQL", "partial", "nice-to-have"),
    ];
    await analyseWith(page, { ...mockResult, rows });
    const partial = page.getByTestId("coverage-bar").locator('[data-segment="partial"]');
    expect((await partial.boundingBox())?.width).toBeGreaterThanOrEqual(4);
  });

  test("has no coverage when nothing can be checked, only the summary", async ({ page }) => {
    await analyseWith(page, { ...mockResult, rows: [] });
    await expect(page.locator(":focus")).toContainText("Summary");
    await expect(page.getByRole("heading", { name: "Requirements and evidence" })).toHaveCount(0);
    await expect(page.getByTestId("coverage-bar")).toHaveCount(0);
    await expect(main(page).getByText(/^Nothing in this description can be checked/)).toHaveText(
      "Nothing in this description can be checked against a CV. Authorisation to work in the EU is left for the interview, since a CV cannot show it.",
    );
  });

  test("fits a 320px screen with a long requirement and the calculation open", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    const long =
      `Experience ${"designing accessible, reusable component libraries ".repeat(3)}`.slice(0, 160);
    await analyseWith(page, {
      ...mockResult,
      rows: [requirement(long, "partial"), ...mockResult.rows],
    });
    await main(page).locator("summary", { hasText: "How it is calculated" }).click();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
});
