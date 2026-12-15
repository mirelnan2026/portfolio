import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, test, type Page, type Route } from "@playwright/test";
import { earlierResultLine, jobMatchMessages, stageLines } from "@/features/job-match/messages";
import { focusHiddenOrUnmarked, textCutBySpacing } from "./a11y-checks";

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
      similarTo: [],
      checks: { rules: [], unlisted: false },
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
 * What the route sends for a reply: a 200 is a stream (the stages, then the result as its last line), any other status
 * a plain JSON error, as the route answers a refusal.
 */
function fulfilment({ status, json }: Reply) {
  if (status !== 200) return { status, json };
  const lines = [{ stage: "extracting" }, { stage: "matching" }, { result: json }];
  return {
    status,
    contentType: "application/x-ndjson; charset=utf-8",
    body: lines.map((line) => `${JSON.stringify(line)}\n`).join(""),
  };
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
    await route.fulfill(fulfilment(answer)).catch(() => undefined);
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
    "Paste one job description: its requirements and responsibilities. 0 / 10,000 characters",
  );
});

test("says why it cannot analyse yet, and sends nothing", async ({ page }) => {
  const { sent } = await fakeJobMatch(page, { status: 200, json: matched });
  await expect(analyse(page)).toHaveAttribute("aria-disabled", "true");
  await expect(analyse(page)).toHaveAccessibleDescription(
    "Paste one job description: its requirements and responsibilities.",
  );
  // The empty field has no line of its own by the button: the guide is the one instruction (2026-12-10).
  await expect(page.getByText("Add a job description")).toHaveCount(0);

  await field(page).fill("React and TypeScript.");
  await expect(page.getByText("21 / 10,000 characters")).toBeVisible();
  await expect(analyse(page)).toHaveAccessibleDescription(
    "Paste at least 200 characters to analyse.",
  );
  // `aria-disabled` keeps it focusable and clickable; Playwright waits for an enabled control unless forced.
  await analyse(page).click({ force: true });
  await analyse(page).press("Enter");
  await expect(main(page).getByRole("status")).toHaveCount(0);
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
  // A short screen, so the area starts below the fold.
  await page.setViewportSize({ width: page.viewportSize()?.width ?? 874, height: 600 });
  await field(page).fill(description);
  await expect(analyse(page)).not.toHaveAttribute("aria-disabled", "true");
  await analyse(page).click();

  // The page moves to where the result will be: its heading, described by the stage, with a skeleton under it.
  const progress = page.getByTestId("analysis-progress");
  await expect(main(page).getByRole("status")).toHaveText("Analysing the description…");
  await expect(page.locator(":focus")).toHaveText("Requirements and evidence");
  await expect(page.locator(":focus")).toHaveAccessibleDescription("Analysing the description…");
  // At the top, under the header, not just in view: `focus()` alone left it at the bottom of a short screen, the
  // stage line, Cancel and the skeleton below it (seen at 874×700, 2026-12-08).
  const heading = progress.getByRole("heading", { name: "Requirements and evidence" });
  await expect
    .poll(async () => {
      const [box, header] = await Promise.all([
        heading.boundingBox(),
        page.getByRole("banner").boundingBox(),
      ]);
      return (
        box !== null && header !== null && box.y >= header.height && box.y < header.height + 80
      );
    })
    .toBe(true);
  await expect(main(page).getByRole("status")).toBeInViewport();
  await expect(progress.getByRole("button", { name: "Cancel" })).toBeInViewport();
  await expect(progress.getByRole("button", { name: "Cancel" })).toBeVisible();
  // A spinner beside the stage, hidden from assistive technology (the status line says it) (2026-12-10).
  await expect(progress.getByTestId("analysis-spinner")).toBeVisible();
  await expect(progress.getByTestId("analysis-spinner")).toHaveAttribute("aria-hidden", "true");
  expect(sent).toEqual([{ description }]);
  await expectNoViolations(page);

  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(main(page).getByRole("status")).toHaveCount(0);
  await expect(progress).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cancel" })).toHaveCount(0);
  await expect(analyse(page)).toBeFocused();
  await expect(main(page).getByRole("alert")).toHaveCount(0);
});

// Code review, 2026-12-08: Cancel went away with the request while it had focus, which fell to the page (WCAG 2.4.3).
test("gives focus to the button when a reply ends the request while Cancel has it", async ({
  page,
}) => {
  const { release } = await fakeJobMatch(page, "hold");
  await field(page).fill(description);
  await analyse(page).click();
  await page.getByRole("button", { name: "Cancel" }).focus();
  release({ status: 429, json: { error: jobMatchMessages.tooFast } });
  await expect(main(page).getByRole("alert")).toHaveText(jobMatchMessages.tooFast);
  await expect(analyse(page)).toBeFocused();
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

// Focus was on the progress area's heading, which goes with the request: it must not fall to the page (WCAG 2.4.3).
// Code review, 2026-12-08: Next runs the page's effects again when Back shows it, and the progress area took focus
// and scrolled to its heading a second time.
test("takes focus for a running analysis once, not again on Back", async ({ page }) => {
  await fakeJobMatch(page, "hold");
  await field(page).fill(description);
  await analyse(page).click();
  await expect(page.locator(":focus")).toHaveText("Requirements and evidence");
  await page.getByRole("banner").getByRole("link", { name: "Mirel Nan" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(page.getByTestId("analysis-progress")).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.locator(":focus")).not.toHaveText("Requirements and evidence");
});

test("gives focus back to the button, above the alert, when a request ends without a result", async ({
  page,
}) => {
  const { release } = await fakeJobMatch(page, "hold");
  await field(page).fill(description);
  await analyse(page).click();
  await expect(page.locator(":focus")).toHaveText("Requirements and evidence");
  release({ status: 503, json: { error: jobMatchMessages.unavailable } });
  await expect(main(page).getByRole("alert")).toHaveText(jobMatchMessages.unavailable);
  await expect(analyse(page)).toBeFocused();
  await expect(page.getByTestId("analysis-progress")).toHaveCount(0);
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
    "Change the description to analyse it again.",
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
    "Change the description to analyse it again.",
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
  await expect(page.locator(":focus")).toHaveText("Requirements and evidence");
  // From the heading, the next Tab stop is Cancel.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  expect(sent).toHaveLength(1);
});

/**
 * Replaces `fetch` for the analysis with a stream the test writes to (`window.jobMatchStream.send(line)`), so the
 * page can be seen between the route's lines; `page.route` can only answer a request whole.
 */
async function streamJobMatch(page: Page) {
  await page.addInitScript(() => {
    const encoder = new TextEncoder();
    const original = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.endsWith("/api/job-match")) return original(input, init);
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          Object.assign(window, {
            jobMatchStream: {
              send: (line: unknown) => {
                controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
              },
              end: () => {
                controller.close();
              },
            },
          });
        },
      });
      return Promise.resolve(
        new Response(body, { headers: { "Content-Type": "application/x-ndjson" } }),
      );
    };
  });
  const send = (line: unknown) =>
    page.evaluate((value) => {
      (
        window as unknown as { jobMatchStream: { send: (line: unknown) => void } }
      ).jobMatchStream.send(value);
    }, line);
  return { send };
}

test("says each stage the route reports while it runs", async ({ page }) => {
  const { send } = await streamJobMatch(page);
  await page.goto("/job-match");
  await field(page).fill(description);
  await analyse(page).click();
  const status = main(page).getByRole("status");
  const cancel = main(page).getByRole("button", { name: "Cancel" });
  await expect(status).toHaveText(stageLines.sending);
  // Measured against the page, not the screen: the page is still scrolling to the progress area.
  const where = () =>
    cancel.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return { x: box.x + window.scrollX, y: box.y + window.scrollY };
    });
  const cancelAt = await where();
  await send({ stage: "extracting" });
  await expect(status).toHaveText(stageLines.extracting);
  // Cancel does not move as the line changes length (it jumped on a phone, 2026-12-10).
  expect(await where()).toEqual(cancelAt);
  await send({ stage: "matching" });
  await expect(status).toHaveText(stageLines.matching);
  expect(await where()).toEqual(cancelAt);
  await expectNoViolations(page);
  await send({ result: { outcome: "matched", atLimit: false, rows: [], forInterview: [] } });
  await expect(status).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Summary" })).toBeVisible();
});

test("the sitemap lists the page while job match is on", async ({ request }) => {
  expect(await (await request.get("/sitemap.xml")).text()).toContain(
    "https://mirelnan.dev/job-match",
  );
});

interface Evidence {
  id: string;
  label: string;
  context: string | null;
  ownership: "owned" | "contributed" | null;
  href: string | null;
}

/** A requirement as the route returns it. */
const requirement = (
  text: string,
  match: "strong" | "partial" | "missing",
  importance: "required" | "nice-to-have" = "required",
  years: { asked: number; shown: number | null } | null = null,
  evidence: Evidence[] = [],
  similarTo: string[] = [],
) => ({
  text,
  kind: "technology",
  importance,
  minMonths: years?.asked ?? null,
  match,
  years,
  similarTo,
  checks: { rules: [], unlisted: false },
  evidence,
});

const skill = (slug: string, label: string, context: string): Evidence => ({
  id: `skill:${slug}`,
  label,
  context,
  ownership: null,
  href: `/?skill=${slug}#skills`,
});

/** The mock's example: 14 of 17 points, Most; evidence of each kind the page shows differently. */
const mockResult = {
  outcome: "matched",
  atLimit: false,
  rows: [
    requirement("Building and maintaining a design system", "strong", "required", null, [
      {
        id: "highlight:jwp-connatix:3",
        label: "Extracted the shared frontend foundation into versioned libraries.",
        context: "JWP Connatix · Content management suite · 2023–2024",
        ownership: "owned",
        href: "/#experience-jwp-connatix",
      },
    ]),
    requirement("5+ years of TypeScript", "strong", "required", { asked: 60, shown: 96 }, [
      skill("typescript", "TypeScript", "8 years"),
    ]),
    requirement("CI/CD", "strong", "required", null, [
      {
        id: "project-highlight:portfolio:0",
        label: "Set up the site's CI pipeline.",
        context: "Portfolio · Personal project · 2026",
        ownership: null,
        href: null,
      },
    ]),
    requirement("5+ years of React", "partial", "required", { asked: 60, shown: 48 }, [
      skill("react", "React.js", "4 years"),
    ]),
    requirement("Kubernetes", "missing", "nice-to-have"),
  ],
  forInterview: [
    { text: "Authorisation to work in the EU", kind: "logistics", importance: "required" },
  ],
};

/** The importance `<select>`s on screen (the table from `md`, the cards below), in their order. */
const importanceSelects = (page: Page) =>
  main(page).getByRole("combobox", { name: /^Importance for / });

/** The summary's line labels ("Strong · 3"), in order. */
const summaryTerms = (page: Page) => main(page).getByRole("term");

/** What is on screen: the table and the cards hold the same text, and the hidden one is `display: none`. */
const shown = (page: Page, text: string | RegExp) =>
  main(page).getByText(text, { exact: true }).filter({ visible: true });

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
    await expect(page.getByTestId("coverage-bar").locator("[data-segment]")).toHaveCount(1);
    // The summary: one line per match in the table's words, then what is worth asking about in the interview.
    await expect(summaryTerms(page)).toHaveText([
      "Strong · 3",
      "Partial · 1",
      "Missing · 1",
      "For the interview · 1 (worth asking about)",
    ]);
    await expect(main(page).getByRole("definition")).toHaveText([
      "Building and maintaining a design system · 5+ years of TypeScript · CI/CD",
      "5+ years of React",
      "Kubernetes",
      "Authorisation to work in the EU",
    ]);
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

  // Owner decision, 2026-12-08 (ADR 0018, the stages): a result left on the page was read as the new one's.
  test("hides the result while a new analysis runs, and brings it back, named, after it fails", async ({
    page,
  }) => {
    let calls = 0;
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/job-match", async (route) => {
      calls += 1;
      if (calls > 1) await held;
      await route.fulfill(
        fulfilment(
          calls === 1
            ? { status: 200, json: mockResult }
            : { status: 503, json: { error: jobMatchMessages.unavailable } },
        ),
      );
    });
    await field(page).fill(description);
    await analyse(page).click();
    const results = page.getByRole("heading", { name: "Requirements and evidence" });
    await expect(results).toBeVisible();
    await expect(main(page).getByText(/^This result is for the previous description/)).toHaveCount(
      0,
    );

    await field(page).fill(`${description} Remote.`);
    await analyse(page).click();
    // Only the progress area's heading: the old result, its summary and its importances are gone.
    await expect(page.getByTestId("analysis-progress")).toBeVisible();
    await expect(results).toHaveCount(1);
    await expect(summaryTerms(page)).toHaveCount(0);
    await expect(importanceSelects(page)).toHaveCount(0);

    release();
    await expect(main(page).getByRole("alert")).toHaveText(jobMatchMessages.unavailable);
    await expect(results).toBeVisible();
    await expect(main(page).getByText(earlierResultLine(description))).toBeVisible();
    // Not news: focus stays on the button, under the alert, instead of moving to the result.
    await page.waitForTimeout(300);
    await expect(analyse(page)).toBeFocused();
    await expectNoViolations(page);
  });

  test("brings the result back, named, after Cancel, and drops the line once the field holds its text again", async ({
    page,
  }) => {
    let calls = 0;
    await page.route("**/api/job-match", async (route) => {
      calls += 1;
      // The second request is never answered: Cancel ends it.
      if (calls === 1) await route.fulfill(fulfilment({ status: 200, json: mockResult }));
    });
    await field(page).fill(description);
    await analyse(page).click();
    await expect(summaryTerms(page).first()).toBeVisible();
    await field(page).fill(`${description} Remote.`);
    await analyse(page).click();
    await page.getByRole("button", { name: "Cancel" }).click();

    const line = main(page).getByText(earlierResultLine(description));
    await expect(line).toBeVisible();
    await page.waitForTimeout(300);
    await expect(analyse(page)).toBeFocused();
    await field(page).fill(description);
    await expect(line).toHaveCount(0);
  });

  // Code review, 2026-12-08: the reply replaced the result, so the table and the importances set were lost.
  test("keeps the result and its importances under the line for a text that is not a job description", async ({
    page,
  }) => {
    let calls = 0;
    await page.route("**/api/job-match", async (route) => {
      calls += 1;
      await route.fulfill(
        fulfilment({
          status: 200,
          json: calls === 1 ? mockResult : { outcome: "not-a-job-description" },
        }),
      );
    });
    await field(page).fill(description);
    await analyse(page).click();
    const kubernetes = main(page).getByRole("combobox", { name: "Importance for Kubernetes" });
    await kubernetes.selectOption("medium");

    await field(page).fill(`${description} Remote.`);
    await analyse(page).click();
    await expect(main(page).getByRole("alert")).toHaveText(jobMatchMessages.notAJobDescription);
    await expect(page.getByRole("heading", { name: "Requirements and evidence" })).toBeVisible();
    await expect(main(page).getByText(earlierResultLine(description))).toBeVisible();
    await expect(kubernetes).toHaveValue("medium");
    await expect(analyse(page)).toHaveAccessibleDescription(
      "Change the description to analyse it again.",
    );
    await expectNoViolations(page);
  });

  test("leaves focus in the field when the visitor went back to it while waiting", async ({
    page,
  }) => {
    const { release } = await fakeJobMatch(page, "hold");
    await field(page).fill(description);
    await analyse(page).click();
    await field(page).click();
    release({ status: 200, json: mockResult });
    await expect(page.getByRole("heading", { name: "Requirements and evidence" })).toBeVisible();
    await page.waitForTimeout(300);
    await expect(field(page)).toBeFocused();
  });

  // Code review, 2026-12-08: hiding the page (Next keeps it in an Activity) aborted the request, silently.
  test("lets a running analysis finish while the visitor leaves the page", async ({ page }) => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let answered = false;
    await page.route("**/api/job-match", async (route) => {
      await held;
      answered = await route
        .fulfill(fulfilment({ status: 200, json: mockResult }))
        .then(() => true)
        .catch(() => false);
    });
    await field(page).fill(description);
    await analyse(page).click();
    await expect(main(page).getByRole("status")).toHaveText(stageLines.sending);

    // The header's name, a Next link home: the page is kept hidden, not unloaded.
    await page.getByRole("banner").getByRole("link", { name: "Mirel Nan" }).click();
    await expect(page).toHaveURL(/\/$/);
    release();
    await expect.poll(() => answered).toBe(true);

    await page.goBack();
    await expect(page.getByRole("heading", { name: "Requirements and evidence" })).toBeVisible();
    await expect(analyse(page)).toHaveAccessibleDescription(
      "Change the description to analyse it again.",
    );
  });

  test("rounds the bar at both ends when everything is covered", async ({ page }) => {
    const rows = ["React", "TypeScript"].map((text) => requirement(text, "strong"));
    await analyseWith(page, { ...mockResult, rows });
    const earned = page.getByTestId("coverage-bar").locator('[data-segment="earned"]');
    await expect(earned).not.toHaveCSS("border-top-right-radius", "0px");
    await expect(earned).not.toHaveCSS("border-top-left-radius", "0px");
  });

  test("says when only the first 40 requirements were analysed", async ({ page }) => {
    await analyseWith(page, { ...mockResult, atLimit: true });
    await expect(
      main(page).getByText(/^Only the first 40 requirements were analysed/),
    ).toBeVisible();
  });

  test("draws a small earned fill at least 4px wide", async ({ page }) => {
    const rows = [
      ...Array.from({ length: 39 }, (_, index) => requirement(`Skill ${String(index)}`, "missing")),
      requirement("GraphQL", "partial", "nice-to-have"),
    ];
    await analyseWith(page, { ...mockResult, rows });
    const earned = page.getByTestId("coverage-bar").locator('[data-segment="earned"]');
    expect((await earned.boundingBox())?.width).toBeGreaterThanOrEqual(4);
  });

  test("has no coverage when nothing can be checked, only the summary", async ({ page }) => {
    await analyseWith(page, { ...mockResult, rows: [] });
    await expect(page.locator(":focus")).toContainText("Summary");
    await expect(page.getByRole("heading", { name: "Requirements and evidence" })).toHaveCount(0);
    await expect(page.getByTestId("coverage-bar")).toHaveCount(0);
    await expect(summaryTerms(page)).toHaveText(["For the interview · 1 (worth asking about)"]);
    await expect(main(page).getByRole("definition")).toHaveText([
      "Authorisation to work in the EU",
    ]);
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

  test("shows each requirement with its importance, evidence and match, grouped", async ({
    page,
  }) => {
    await analyseWith(page, mockResult);
    // Each group's heading, and the summary's line in the same words.
    await expect(shown(page, "Strong · 3")).toHaveCount(2);
    await expect(shown(page, "Partial · 1")).toHaveCount(2);
    await expect(shown(page, "Missing · 1")).toHaveCount(2);

    // Strong, Partial, Missing; required before nice to have: the order fixed when the result arrived.
    const selects = importanceSelects(page);
    await expect(selects).toHaveCount(5);
    const names = await selects.evaluateAll((elements) =>
      elements.map((element) => element.getAttribute("aria-label")),
    );
    expect(names).toEqual([
      "Importance for Building and maintaining a design system",
      "Importance for 5+ years of TypeScript",
      "Importance for CI/CD",
      "Importance for 5+ years of React",
      "Importance for Kubernetes",
    ]);
    await expect(selects.first()).toHaveValue("high");
    await expect(selects.last()).toHaveValue("low");
    await expect(shown(page, "Nice to have")).toHaveCount(1);

    // A highlight: its sentence, Owned, and its place as the link.
    await expect(shown(page, "Owned")).toHaveCount(1);
    await expect(
      main(page).getByRole("link", {
        name: "JWP Connatix · Content management suite · 2023–2024",
      }),
    ).toHaveAttribute("href", "/#experience-jwp-connatix");
    // A skill: its name as the link, then the years in the CV; the years asked only on a row short of Strong, where
    // they explain why (on a Strong row "4 years, 6 years asked" read as a gap, 2026-12-11).
    await expect(main(page).getByRole("link", { name: "TypeScript", exact: true })).toHaveAttribute(
      "href",
      "/?skill=typescript#skills",
    );
    await expect(shown(page, /^TypeScript · /).locator("..")).toHaveText("TypeScript · 8 years");
    await expect(shown(page, "React.js").locator("..")).toHaveText(
      "React.js · 4 years, 5 years asked",
    );
    // A personal project has no place on the home page: its context stays text.
    await expect(shown(page, "Portfolio · Personal project · 2026")).toBeVisible();
    await expect(
      main(page).getByRole("link", { name: "Portfolio · Personal project · 2026" }),
    ).toHaveCount(0);
    await expect(shown(page, "Not in the CV.")).toBeVisible();

    const pills = main(page).locator("[data-match]").filter({ visible: true });
    await expect(pills).toHaveText(["Strong", "Strong", "Strong", "Partial", "Missing"]);
    await expectNoViolations(page);
  });

  test("puts the summary right under the bar, before the requirements", async ({
    page,
    isMobile,
  }) => {
    await analyseWith(page, mockResult);
    // Measured against the page, not the screen: the page may still be scrolling to the result (failed in CI on the
    // screen's coordinates, 2026-12-10).
    const top = (locator: Locator) =>
      locator.evaluate((element) => element.getBoundingClientRect().top + window.scrollY);
    const selects = importanceSelects(page).filter({ visible: true });
    expect(await top(summaryTerms(page).first())).toBeLessThan(await top(selects.first()));
    // The caution closes the result, after the last requirement.
    const caution = main(page).getByText(/^AI answers can be wrong/);
    expect(await top(caution)).toBeGreaterThan(await top(selects.last()));
    // On a phone each card's match sits on the card's first line, above the importance: next to the importance it
    // did not fit at 390px and wrapped (2026-12-10).
    if (isMobile) {
      const card = main(page).getByRole("listitem").filter({ visible: true }).first();
      const pillTop = await top(card.locator("[data-match]"));
      expect(pillTop).toBeLessThan((await top(card)) + 40);
      expect(pillTop).toBeLessThan(await top(card.getByRole("combobox")));
    }
    // On a phone the cards have no explanation line: the group headings say it.
    if (isMobile)
      await expect(
        main(page)
          .getByText(/^Grouped by match/)
          .filter({ visible: true }),
      ).toHaveCount(0);
    await expectNoViolations(page);
  });

  test("names what a related skill is similar to, after its years", async ({ page }) => {
    await analyseWith(page, {
      ...mockResult,
      rows: [
        requirement(
          "Vue.js",
          "partial",
          "required",
          null,
          [skill("react", "React.js", "4 years"), skill("angular", "Angular", "10+ yrs")],
          ["Vue.js"],
        ),
      ],
    });
    await expect(shown(page, "React.js").locator("..")).toHaveText(
      "React.js · 4 years · similar to Vue.js",
    );
    await expect(shown(page, "Angular").locator("..")).toHaveText(
      "Angular · 10+ yrs · similar to Vue.js",
    );
  });

  test("shows the first pieces of evidence, the rest behind a toggle", async ({
    page,
    isMobile,
  }) => {
    const five = ["angular", "react", "vue", "svelte", "solid"].map((slug) =>
      skill(slug, slug.toUpperCase(), "1 year"),
    );
    await analyseWith(page, {
      ...mockResult,
      rows: [
        requirement("A frontend framework", "strong", "required", null, five),
        requirement("Another framework", "strong", "required", null, five.slice(0, 3)),
      ],
    });
    // Two on a phone's card, three in the table; one more than that is shown, not put behind a toggle.
    await expect(shown(page, "VUE")).toHaveCount(isMobile ? 1 : 2);
    const toggle = main(page)
      .locator("summary", { hasText: "Show all 5 pieces of evidence" })
      .filter({ visible: true });
    await expect(toggle).toHaveCount(1);
    await expect(shown(page, "SOLID")).toHaveCount(0);
    await toggle.click();
    await expect(shown(page, "SOLID")).toHaveCount(1);
    await expect(shown(page, "Show fewer")).toBeVisible();
  });

  test("re-weighs the bar when an importance changes, without moving a row or asking again", async ({
    page,
  }) => {
    const { sent } = await fakeJobMatch(page, { status: 200, json: mockResult });
    await field(page).fill(description);
    await analyse(page).click();
    const band = main(page).getByText("of what matters to you is in the CV");
    await expect(band).toHaveText("Most of what matters to you is in the CV");

    // Kubernetes, Missing, from Low to High: 14 of 20 points, over half and under three quarters.
    await main(page)
      .getByRole("combobox", { name: "Importance for Kubernetes" })
      .selectOption("high");
    await expect(band).toHaveText("More than half of what matters to you is in the CV");
    await expectNoViolations(page);
    await expect(importanceSelects(page).last()).toHaveAccessibleName("Importance for Kubernetes");
    await expect(
      page.getByTestId("coverage-bar").locator('[data-segment="earned"]'),
    ).toHaveAttribute("style", "width: 70%;");

    for (const select of await importanceSelects(page).all())
      await select.selectOption("not-counted");
    await expect(
      main(page).getByText("Give at least one requirement an importance."),
    ).toBeVisible();
    await expect(page.getByTestId("coverage-bar")).toHaveCount(0);
    expect(sent).toHaveLength(1);
  });

  test("finds the result again on Back from an evidence link", async ({ page }) => {
    await analyseWith(page, mockResult);
    await main(page)
      .getByRole("combobox", { name: "Importance for Kubernetes" })
      .selectOption("medium");
    await main(page).getByRole("link", { name: "TypeScript", exact: true }).click();
    await expect(page).toHaveURL(/\/\?skill=typescript#skills$/);

    await page.goBack();
    await expect(page).toHaveURL(/\/job-match$/);
    await expect(
      main(page).getByRole("combobox", { name: "Importance for Kubernetes" }),
    ).toHaveValue("medium");
    // Focus moved to the heading once, when the result arrived; coming back does not move it there again. The page's
    // effects run again as it is shown, so wait past them before reading where focus is.
    await page.waitForTimeout(500);
    // The heading's focus wrapper holds the heading as its own child; the body holds everything.
    expect(
      await page.evaluate(
        () =>
          document.activeElement?.querySelector(":scope > #job-match-results") instanceof Element,
      ),
    ).toBe(false);
  });

  test("keeps every text whole with WCAG text spacing, the calculation open", async ({ page }) => {
    await analyseWith(page, mockResult);
    await main(page).locator("summary", { hasText: "How it is calculated" }).click();
    expect(await textCutBySpacing(page)).toEqual([]);
  });

  test("never hides the focus under the header, through the whole result", async ({ page }) => {
    await analyseWith(page, mockResult);
    await main(page).locator("summary", { hasText: "How it is calculated" }).click();
    expect(await focusHiddenOrUnmarked(page)).toEqual([]);
  });

  test("keeps the bar's fill in forced colours", async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await analyseWith(page, mockResult);
    const bar = page.getByTestId("coverage-bar");
    const background = await bar.evaluate((element) => getComputedStyle(element).backgroundColor);
    const fill = await bar
      .locator('[data-segment="earned"]')
      .evaluate((element) => getComputedStyle(element).backgroundColor);
    // Filled: not the page's colour, not transparent, so the bar is not empty under "Most".
    expect(fill).not.toBe(background);
    expect(fill).not.toBe("rgba(0, 0, 0, 0)");
  });

  test("fits the table at 768px with a long requirement", async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1000 });
    const long =
      `Experience ${"designing accessible, reusable component libraries ".repeat(3)}`.slice(0, 160);
    await analyseWith(page, {
      ...mockResult,
      rows: [requirement(long, "partial"), ...mockResult.rows],
    });
    await expect(main(page).getByRole("table", { name: /^Grouped by match/ })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
});

test.describe("the ways in", () => {
  /** The navigation on screen: inline from `lg`, the sheet's below it. */
  const nav = (page: Page) =>
    page.getByRole("navigation", { name: "Sections" }).filter({ visible: true });

  // Code review, 2026-12-08: the section links were plain anchors, so one from this page loaded the whole site again
  // and lost what the visitor had typed (and the chat's conversation).
  test("a section link from the page keeps it, so Back finds the field as it was", async ({
    page,
    isMobile,
  }) => {
    await field(page).fill(description);
    await page.evaluate(() => {
      (window as unknown as { stayed: boolean }).stayed = true;
    });
    if (isMobile) await page.getByRole("button", { name: "Menu" }).click();
    await nav(page).getByRole("link", { name: "Experience" }).click();
    await expect(page).toHaveURL(/\/#experience$/);
    await expect(page.getByRole("heading", { name: "Experience", level: 2 })).toBeInViewport();
    expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(
      true,
    );

    await page.goBack();
    await expect(field(page)).toHaveValue(description);
  });

  test("the header links the page, among the pages after the sections, and marks it while it is open", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/");
    if (isMobile) {
      await page.getByRole("button", { name: "Menu" }).click();
      const sheet = page.getByRole("dialog", { name: "Menu" });
      // The pages after the sections: job match, then the MCP server's page (CI builds both flags on).
      expect((await sheet.getByRole("link").allInnerTexts()).slice(-2)).toEqual([
        "Job match",
        "MCP",
      ]);
      await expect(sheet.getByRole("separator")).toBeVisible();
      await expectNoViolations(page);
    } else {
      expect((await nav(page).getByRole("link").allInnerTexts()).slice(-2)).toEqual([
        "Job match",
        "MCP",
      ]);
    }
    await expect(nav(page).getByRole("link", { name: "Job match" })).not.toHaveAttribute(
      "aria-current",
    );

    await nav(page).getByRole("link", { name: "Job match" }).click();
    await expect(page).toHaveURL(/\/job-match$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Match me to your role");
    if (isMobile) {
      await expect(page.getByRole("dialog", { name: "Menu" })).toHaveCount(0);
      await page.getByRole("button", { name: "Menu" }).click();
    }
    await expect(nav(page).getByRole("link", { name: "Job match" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("a rule sets the page apart from the sections in the inline navigation", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "the inline row is for wide screens; the sheet has its own rule");
    await page.goto("/");
    const box = (name: string) => nav(page).getByRole("link", { name, exact: true }).boundingBox();
    const [howIWork, education, jobMatch] = await Promise.all([
      box("How I work"),
      box("Education"),
      box("Job match"),
    ]);
    const gap = (left: typeof education, right: typeof education) =>
      (right?.x ?? 0) - ((left?.x ?? 0) + (left?.width ?? 0));
    const betweenSections = gap(howIWork, education);
    // Two gaps and the rule between them; the rule itself is decoration, hidden from assistive technology.
    expect(gap(education, jobMatch)).toBeGreaterThan(2 * betweenSections);
    await expect(nav(page).getByRole("separator")).toHaveCount(0);
  });

  test("the inline navigation starts where it fits; the menu holds it below", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "widths set on the desktop project");
    for (const [width, inline] of [
      [768, false],
      [1023, false],
      [1024, true],
    ] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");
      await expect(
        page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Job match" }),
      ).toBeVisible({ visible: inline });
      await expect(page.getByRole("button", { name: "Menu" })).toBeVisible({ visible: !inline });
      // Nothing scrolls sideways, and the name in the header stays on one line.
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBe(0);
      const name = page.getByRole("banner").getByRole("link", { name: "Mirel Nan" });
      expect((await name.boundingBox())?.height).toBeLessThan(30);
    }
  });

  test("the home page's card opens the page, beside the hero on desktop", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/");
    const card = page.getByRole("complementary", { name: "Match me to your role" });
    const intro = page.getByRole("heading", { level: 1 });
    const [cardBox, introBox] = await Promise.all([card.boundingBox(), intro.boundingBox()]);
    if (cardBox === null || introBox === null) throw new Error("the hero or the card is not shown");
    if (isMobile) expect(cardBox.y).toBeGreaterThan(introBox.y + introBox.height);
    else expect(cardBox.x).toBeGreaterThan(introBox.x + introBox.width);

    // One link, its name the title: the card is one target.
    await expect(card.getByRole("link")).toHaveCount(1);
    await card.getByRole("link", { name: "Match me to your role" }).click();
    await expect(page).toHaveURL(/\/job-match$/);
  });

  // Seen at 874px, 2026-12-08: under the hero the card ran to the container's edge, past everything above it.
  test("under the hero, the card is no wider than the intro", async ({ page, isMobile }) => {
    test.skip(isMobile, "the widths between the phone and the two columns");
    await page.goto("/");
    const card = page.getByRole("complementary", { name: "Match me to your role" });
    const intro = page.getByText(/^Frontend engineer with/);
    for (const width of [800, 874, 1023]) {
      await page.setViewportSize({ width, height: 800 });
      const [cardBox, introBox] = await Promise.all([card.boundingBox(), intro.boundingBox()]);
      if (cardBox === null || introBox === null)
        throw new Error("the hero or the card is not shown");
      expect(cardBox.y, `under the hero at ${String(width)}px`).toBeGreaterThan(introBox.y);
      expect(cardBox.width, `as wide as the intro at ${String(width)}px`).toBeLessThanOrEqual(
        Math.ceil(introBox.width),
      );
    }
  });
});

// ADR 0021: on every build but production's, a result has a debug tool under its heading that copies it as JSON. This build is
// local (no VERCEL_ENV), so it is on; the production build check is that "Copy debug data" is not in `.next/static`.
test.describe("the debug copy, off production only", () => {
  test("copies the result as the page holds it, the importances set included, and says so", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await analyseWith(page, mockResult);
    await importanceSelects(page).first().selectOption("Medium");
    const debug = main(page).getByRole("complementary", { name: "Debug" });
    await debug.getByRole("button", { name: "Copy debug data" }).click();
    await expect(debug.getByText("Copied to the clipboard as JSON.")).toBeVisible();

    const copied = JSON.parse(await page.evaluate(() => navigator.clipboard.readText())) as Record<
      string,
      unknown
    > & { rows: Record<string, unknown>[] };
    expect(copied).toMatchObject({
      kind: "job-match-debug",
      version: 1,
      build: "local",
      description,
      atLimit: false,
      forInterview: mockResult.forInterview,
    });
    expect(copied.rows.map(({ text }) => text)).toEqual(mockResult.rows.map(({ text }) => text));
    expect(copied.rows[0]).toMatchObject({
      ...mockResult.rows[0],
      startingImportance: "high",
      pageImportance: "medium",
    });
    await expectNoViolations(page);
  });

  test("sits under the result's heading, before the coverage, so it is on screen when the result arrives", async ({
    page,
  }) => {
    // The page scrolls smoothly to the result, and boxes read one after another while it moves are each from another
    // scroll position: on CI the heading came out below the debug box (2026-12-14). Reduced motion makes the scroll
    // instant, and the three tops are read in one evaluation, so the order is the layout's, not the timing's.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await analyseWith(page, mockResult);
    const debug = main(page).getByRole("complementary", { name: "Debug" });
    await expect(debug).toBeInViewport();
    const elements = await Promise.all([
      main(page).getByRole("heading", { name: "Requirements and evidence" }).elementHandle(),
      debug.elementHandle(),
      main(page)
        .getByText("How it is calculated")
        .filter({ visible: true })
        .first()
        .elementHandle(),
    ]);
    const [heading, debugTop, coverage] = await page.evaluate(
      (nodes) => nodes.map((node) => node.getBoundingClientRect().top),
      elements,
    );
    expect(heading).toBeLessThan(debugTop ?? Number.NEGATIVE_INFINITY);
    expect(debugTop).toBeLessThan(coverage ?? Number.NEGATIVE_INFINITY);
  });

  test("is there when nothing was checkable too", async ({ page }) => {
    await analyseWith(page, { ...mockResult, rows: [] });
    await expect(main(page).getByRole("button", { name: "Copy debug data" })).toBeVisible();
  });
});
