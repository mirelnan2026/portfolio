import { expect, test } from "@playwright/test";

test("the home page names the owner and links every section", async ({ page, isMobile }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mirel Nan");
  if (isMobile) {
    await page.getByRole("button", { name: "Menu" }).click();
  }
  const nav = page.getByRole("navigation", { name: "Sections" }).last();
  const sections = [
    "Highlights",
    "How I work",
    "Skills",
    "Experience",
    "Education",
    "Case studies",
  ];
  for (const section of sections) {
    await expect(nav.getByRole("link", { name: section })).toBeVisible();
  }
  // In the page's order (2026-12-15): the links come first, then the pages after the rule.
  expect((await nav.getByRole("link").allInnerTexts()).slice(0, sections.length)).toEqual(sections);
});

test("a ?skill= link selects the skill and marks the roles that used it", async ({ page }) => {
  await page.goto("/?skill=php");
  await expect(page.getByRole("button", { name: /^PHP/, pressed: true })).toBeVisible();
  await expect(page.locator("#experience-ringier")).toContainText("PHP");
});

test("a skill used only in a personal project shows the project in its panel", async ({ page }) => {
  await page.goto("/?skill=nextjs");
  await expect(page.getByRole("button", { name: /^Next\.js/, pressed: true })).toBeVisible();
  // The panel is an aside on large screens and sits under the skill's group on small ones: one of them is visible.
  // A regex, because a string `hasText` ignores case and would also match the case study ("Personal project · …").
  const project = page
    .getByRole("listitem")
    .filter({ hasText: /mirelnan\.dev · personal project · / })
    .filter({ visible: true });
  await expect(project).toHaveCount(1);
  await expect(project).toContainText("mirelnan.dev");
});

test("every response carries the security headers", async ({ request }) => {
  const response = await request.get("/");
  const headers = response.headers();
  expect(headers["content-security-policy"]).toContain("default-src 'self'");
  expect(headers["strict-transport-security"]).toContain("max-age=");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["cross-origin-opener-policy"]).toBe("same-origin");
});

test("search engines and AI get the metadata, structured data and llms.txt", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/^Mirel Nan · /);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://mirelnan.dev",
  );
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    "content",
    /opengraph-image/,
  );
  const jsonLd: unknown = JSON.parse(
    (await page.locator('script[type="application/ld+json"]').textContent()) ?? "{}",
  );
  expect(jsonLd).toMatchObject({
    "@type": "ProfilePage",
    mainEntity: { "@type": "Person", name: "Mirel Nan" },
  });
  for (const path of ["/robots.txt", "/sitemap.xml", "/llms.txt"]) {
    expect((await request.get(path)).status()).toBe(200);
  }
});

test("an unknown address is a real 404", async ({ request }) => {
  expect((await request.get("/no-such-page")).status()).toBe(404);
});

test("a page that fails in the browser shows the error page inside the site", async ({ page }) => {
  await page.goto("/?e2e-error=page");
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText("Something went wrong");
  // The focus starts at the heading, and the root layout's header and footer stay.
  await expect(heading).toBeFocused();
  await expect(page.getByRole("banner")).toBeVisible();
  await expect(page.getByRole("contentinfo")).toBeVisible();
  // Nothing about the error itself reaches the visitor.
  await expect(page.locator("body")).not.toContainText("E2E:");

  // "Try again" renders the page again; once the cause is gone, the portfolio comes back.
  await page.evaluate(() => {
    window.history.replaceState(null, "", "/");
  });
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mirel Nan");
});

test("a root layout that fails shows its own document with a way home", async ({ page }) => {
  await page.goto("/?e2e-error=global");
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText("Something went wrong");
  await expect(heading).toBeFocused();
  await expect(page).toHaveTitle("Something went wrong");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  // The layout failed, so its header is gone; the way home is a full page load.
  await expect(page.getByRole("banner")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("E2E:");

  await page.getByRole("link", { name: "Back to the portfolio" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mirel Nan");
});

test("trying again after the root layout failed brings the whole site back", async ({ page }) => {
  await page.goto("/?e2e-error=global");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Something went wrong");
  await page.evaluate(() => {
    window.history.replaceState(null, "", "/");
  });
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mirel Nan");
  await expect(page.getByRole("banner")).toBeVisible();
});

test("the keyboard reaches both ways out of the error page", async ({ page }) => {
  await page.goto("/?e2e-error=global");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Try again" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Back to the portfolio" })).toBeFocused();
});

// Page redesign (2026-12-04): every section of the home page sits in a full-width PageSection, and their
// backgrounds alternate from the hero down: plain, band, plain… For developers closes the page (2026-12-15; CI
// builds it with MCP_ENABLED=true), on the band, so the last two areas before the footer are not both plain.
for (const colorScheme of ["light", "dark"] as const) {
  test(`every section alternates plain and band backgrounds across the whole width in ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/");
    const look = await page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      const wrappers = [...document.querySelectorAll("main > *")].filter(
        (element) => element.tagName !== "SCRIPT",
      );
      return {
        page: getComputedStyle(document.body).backgroundColor,
        wrappers: wrappers.map((element) => ({
          background: getComputedStyle(element).backgroundColor,
          fullWidth: Math.round(element.getBoundingClientRect().width) === width,
          section: element.querySelector("section")?.getAttribute("aria-labelledby") ?? null,
        })),
      };
    });
    // The order chosen on 2026-12-15: the hero, Highlights, How I work, Skills, Experience, Education and Languages
    // together, Case studies, then For developers.
    expect(look.wrappers.map((wrapper) => wrapper.section)).toEqual([
      "hero-title",
      "highlights-title",
      "how-i-work-title",
      "skills-title",
      "experience-title",
      "education-title",
      "case-studies-title",
      "for-developers-title",
    ]);
    const band = look.wrappers[1]?.background;
    // Not transparent: without its band every wrapper would be, and differ from the page's colour all the same.
    expect(band).not.toBe("rgba(0, 0, 0, 0)");
    expect(band).not.toBe(look.page);
    look.wrappers.forEach((wrapper, index) => {
      expect(wrapper.fullWidth).toBe(true);
      expect(wrapper.background).toBe(index % 2 === 0 ? "rgba(0, 0, 0, 0)" : band);
    });
  });
}

// Shared components (2026-12-04): every card is the one Card surface, the page background with the same 20px padding,
// so a card on a band stands out from it in both themes.
for (const colorScheme of ["light", "dark"] as const) {
  test(`every card has the page background and the same padding in ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/?skill=ci-cd");
    // The phone panel is rendered once the filter has hydrated and the skill shows as pressed.
    await expect(
      page.getByRole("button", { name: /^Continuous Integration/, pressed: true }).first(),
    ).toBeVisible();
    const cards = await page.locator('[data-slot="card"]').evaluateAll((elements) =>
      elements.map((card) => {
        const style = getComputedStyle(card);
        return {
          background: style.backgroundColor,
          padding: style.padding,
          radius: style.borderRadius,
        };
      }),
    );
    const pageBackground = await page.evaluate(
      () => getComputedStyle(document.body).backgroundColor,
    );
    // Highlights (4), How I work (3) and the skill panel, phone and desktop (2).
    expect(cards.length).toBeGreaterThanOrEqual(9);
    for (const card of cards) {
      expect(card).toEqual({
        background: pageBackground,
        padding: "20px",
        radius: cards[0]?.radius,
      });
    }
  });
}

// Shared components (2026-12-04): every "Show all / Show fewer" toggle is the one Disclosure.
test("each disclosure reads one label for its own state, with a 24px target (44px on touch)", async ({
  page,
  isMobile,
}) => {
  await page.goto("/");
  const disclosures = page.locator('[data-slot="disclosure"]');
  // The timeline's "Show all N", "Show all N skills by category" and one per case study.
  expect(await disclosures.count()).toBeGreaterThanOrEqual(3);
  for (const disclosure of await disclosures.all()) {
    const summary = disclosure.locator("summary");
    const [closed, open] = await summary.locator("span").all();
    if (closed === undefined || open === undefined) throw new Error("a disclosure has two labels");
    await summary.scrollIntoViewIfNeeded();
    await expect(closed).toBeVisible();
    await expect(open).toBeHidden();
    expect((await summary.boundingBox())?.height).toBeGreaterThanOrEqual(isMobile ? 44 : 24);
    await summary.click();
    await expect(disclosure).toHaveAttribute("open", "");
    await expect(open).toBeVisible();
    await expect(closed).toBeHidden();
  }
});

test("a closed disclosure inside an open one still reads its closed label", async ({ page }) => {
  // After hydration (the skill shows as pressed), so React does not replace what the test adds.
  await page.goto("/?skill=ci-cd");
  await expect(
    page.getByRole("button", { name: /^Continuous Integration/, pressed: true }).first(),
  ).toBeVisible();
  // No disclosure is nested in today's data, but one could be (a role with more than five highlights under
  // "Earlier experience"): put a copy of a case study's inside the open skill list. With `group-open`, the open
  // outer disclosure made the closed inner one read "Show less".
  await page.evaluate(() => {
    const outer = document.querySelector<HTMLDetailsElement>('#skills [data-slot="disclosure"]');
    const inner = document.querySelector('#case-studies [data-slot="disclosure"]');
    if (outer === null || inner === null) throw new Error("both disclosures are on the page");
    outer.open = true;
    outer.append(inner.cloneNode(true));
  });
  const inner = page.locator('#skills [data-slot="disclosure"] [data-slot="disclosure"]');
  await inner.scrollIntoViewIfNeeded();
  await expect(inner.getByText("Read the case study")).toBeVisible();
  await expect(inner.getByText("Show less")).toBeHidden();
});

// Shared components (2026-12-04): every link that opens a new tab is the one ExternalLink (WCAG G201). Checked on
// every <a target="_blank"> of the page, so a link written by hand without them fails too.
for (const path of ["/", "/accessibility"]) {
  test(`every link to a new tab on ${path} says so and keeps the opener out`, async ({ page }) => {
    await page.goto(path);
    const links = page.locator('a[target="_blank"]');
    // The hero's LinkedIn and the timeline's products, the footer's LinkedIn on every page.
    expect(await links.count()).toBeGreaterThanOrEqual(path === "/" ? 3 : 1);
    for (const link of await links.all()) {
      await expect(link).toHaveAttribute("rel", "noopener noreferrer");
      await expect(link).toHaveAccessibleName(/\S \(opens in a new tab\)$/);
      // ↗ is tied to the link's last word by a no-break space, so it never wraps onto a line alone.
      expect(await link.evaluate((element) => element.textContent.includes("\u00a0↗"))).toBe(true);
      await expect(link.locator('span[aria-hidden="true"]')).toHaveText("↗");
    }
  });
}

test("a link to a new tab in a muted line stands out in the text colour", async ({ page }) => {
  await page.goto("/");
  const text = await page.evaluate(() => getComputedStyle(document.body).color);
  // The `emphasis` variant: the hero's LinkedIn and every product in the timeline.
  const links = [
    page.locator('section[aria-labelledby="hero-title"] a[target="_blank"]').first(),
    ...(await page.locator('#experience a[target="_blank"]').all()),
  ];
  expect(links.length).toBeGreaterThanOrEqual(2);
  for (const link of links) {
    const look = await link.evaluate((a) => {
      const style = getComputedStyle(a);
      return { color: style.color, size: style.fontSize, weight: style.fontWeight };
    });
    expect(look).toEqual({ color: text, size: "14px", weight: "500" });
  }
});

for (const width of [320, 1440]) {
  test(`nothing scrolls sideways at ${String(width)}px, with the longest skill selected and every disclosure open`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/?skill=ci-cd");
    await expect(
      page.getByRole("button", { name: /^Continuous Integration/, pressed: true }).first(),
    ).toBeVisible();
    await page.evaluate(() => {
      for (const details of document.querySelectorAll("details")) details.open = true;
    });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
}

// Found on the preview, 2026-12-08: the header had 16px at the sides and the sections 24px, so the name stood 8px
// outside the page's column.
test("the header's name lines up with the page's content", async ({ page }) => {
  await page.goto("/");
  const [name, title] = await Promise.all([
    page.getByRole("banner").getByRole("link", { name: "Mirel Nan" }).boundingBox(),
    page.getByRole("heading", { level: 1 }).boundingBox(),
  ]);
  expect(name?.x).toBeCloseTo(title?.x ?? -1, 0);
});

test("the header marks the section being read", async ({ page, isMobile }) => {
  test.skip(isMobile, "the inline navigation is shown from md up");
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Sections" });
  // Scrolled as a reader would, by the heading: the section starts a padding above it.
  for (const [id, name] of [
    ["skills-title", "Skills"],
    ["case-studies-title", "Case studies"],
  ] as const) {
    await page.locator(`#${id}`).evaluate((heading) => {
      heading.scrollIntoView();
    });
    await expect(nav.getByRole("link", { name })).toHaveAttribute("aria-current", "location");
  }
});

for (const path of ["/job-match", "/no-such-page"]) {
  test(`the header marks no section on ${path}`, async ({ page, isMobile }) => {
    test.skip(isMobile, "the inline navigation is shown from lg up");
    // Loaded directly, then scrolled to the footer: the footer alone marked the last section (2026-12-08).
    await page.goto(path);
    await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
    await page.waitForTimeout(500);
    await expect(
      page.getByRole("navigation", { name: "Sections" }).locator('[aria-current="location"]'),
    ).toHaveCount(0);
  });

  test(`the header marks no section on ${path} after a link from the home page`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile || path !== "/job-match", "the inline link, on the page it leads to");
    await page.goto("/");
    await page
      .getByRole("navigation", { name: "Sections" })
      .getByRole("link", { name: "Job match" })
      .click();
    await expect(page).toHaveURL(/\/job-match$/);
    await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
    await page.waitForTimeout(500);
    await expect(
      page.getByRole("navigation", { name: "Sections" }).locator('[aria-current="location"]'),
    ).toHaveCount(0);
  });
}

test("a new page starts at its top at once, without the smooth scroll anchors get", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the inline link is shown from lg up");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await page.evaluate(() => {
    window.scrollTo({ top: document.documentElement.scrollHeight / 2, behavior: "instant" });
  });
  await page
    .getByRole("navigation", { name: "Sections" })
    .getByRole("link", { name: "Job match" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Match me to your role");
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("a section focused from a link shows its whole focus outline on the screen", async ({
  page,
}) => {
  await page.goto("/");
  // What the chat does after following a source chip to a section: the 2px outline, 2px out, must not be cut.
  const section = page.locator("#how-i-work");
  await section.evaluate((element) => {
    element.setAttribute("tabindex", "-1");
    element.focus();
  });
  await expect(section).toBeFocused();
  await expect(section).toHaveCSS("outline-style", "solid");
  const edges = await section.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return { left: box.left, right: document.documentElement.clientWidth - box.right };
  });
  expect(edges.left).toBeGreaterThanOrEqual(4);
  expect(edges.right).toBeGreaterThanOrEqual(4);
});

test("an owned highlight carries the Owned pill with a check mark; contributed work carries no label", async ({
  page,
}) => {
  await page.goto("/");
  const cards = page.locator("#highlights article");
  const owned = cards.filter({ hasText: "Owned" });
  await expect(owned.first()).toBeVisible();
  // The word names the state, the check is decoration: never colour alone.
  for (const card of await owned.all()) {
    const pill = card.getByText("Owned", { exact: true });
    await expect(pill).toBeVisible();
    await expect(pill.locator("svg")).toHaveAttribute("aria-hidden", "true");
  }
  expect(await cards.count()).toBeGreaterThan(await owned.count());
  await expect(cards.first().getByRole("heading", { level: 3 })).toHaveCSS("font-size", "16px");
});

// Owner decision, 2026-12-13: a role shows its first 3 highlights, the rest behind "Show all N".
test("a role shows its first three highlights and the rest behind Show all", async ({ page }) => {
  await page.goto("/");
  const role = page.locator("#experience-jwp-connatix");
  const highlights = role.locator("ul.list-disc > li");
  const total = await highlights.count();
  expect(total).toBeGreaterThan(3);
  const toggle = role.locator("summary", { hasText: `Show all ${String(total)}` });
  await toggle.scrollIntoViewIfNeeded();
  for (const [index, highlight] of (await highlights.all()).entries()) {
    if (index < 3) await expect(highlight).toBeVisible();
    else await expect(highlight).toBeHidden();
  }
  await toggle.click();
  for (const highlight of await highlights.all()) await expect(highlight).toBeVisible();
});

// Owner decision, 2026-12-09: a personal project's card names it as one, without the "Owned" pill, and leads to its
// case study, which the link must reach.
test("a personal project's highlight reads as one, without the Owned pill, and links to its case study", async ({
  page,
}) => {
  await page.goto("/");
  const card = page.locator("#highlights article").filter({ hasText: "Personal project" });
  await expect(card).toHaveCount(1);
  await expect(card.getByText("Owned", { exact: true })).toHaveCount(0);
  const link = card.getByRole("link", { name: /Personal project/ });
  await expect(link).toHaveAttribute("href", /^#case-study-/);
  await link.click();
  const target = decodeURIComponent((await link.getAttribute("href")) ?? "");
  await expect(page.locator(target)).toBeInViewport();
});

test("every skill's time stays on one line, even beside the longest name at 320px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/?skill=ci-cd");
  // The filter has hydrated once the skill shows as pressed; only then is the list final.
  await expect(
    page.getByRole("button", { name: /^Continuous Integration/, pressed: true }).first(),
  ).toBeVisible();
  await page.evaluate(() => {
    for (const details of document.querySelectorAll("details")) details.open = true;
  });
  const times = await page
    .locator('#skills button[aria-pressed] > span[aria-hidden="true"]')
    .evaluateAll((spans) =>
      spans.map((span) => ({
        whiteSpace: getComputedStyle(span).whiteSpace,
        lines: span.getClientRects().length,
      })),
    );
  expect(times.length).toBeGreaterThan(12);
  // "nowrap" itself, since at 320px a time breaks only when it happens to fall at the end of a line.
  for (const time of times) {
    expect(time).toEqual({ whiteSpace: "nowrap", lines: 1 });
  }
});

test("each How I work step shows its icon as decoration, in the text colour", async ({ page }) => {
  await page.goto("/");
  const steps = page.locator("#how-i-work ol > li");
  // The accessible names: the step number is aria-hidden, the icon adds nothing.
  const names = ["Specify", "Implement", "Own the result"];
  await expect(steps).toHaveCount(names.length);
  for (const [index, name] of names.entries()) {
    const heading = steps.nth(index).getByRole("heading", { level: 3 });
    await expect(heading).toHaveAccessibleName(name);
    await expect(heading.locator('span[aria-hidden="true"]')).toHaveText(`${String(index + 1)} ·`);
    // 16px like the other card titles, number and title in one teal style (owner, 2026-12-04).
    await expect(heading).toHaveCSS("font-size", "16px");
    const colours = await heading.evaluate((h3) => ({
      title: getComputedStyle(h3).color,
      number: getComputedStyle(h3.querySelector("span") ?? h3).color,
      text: getComputedStyle(document.body).color,
    }));
    expect(colours.number).toBe(colours.title);
    expect(colours.title).not.toBe(colours.text);
  }
  for (const step of await steps.all()) {
    const icon = step.locator("svg");
    await expect(icon).toHaveCount(1);
    await expect(icon).toHaveAttribute("aria-hidden", "true");
    // Teal marks information only: the icon takes the text colour, not the step title's teal.
    const colours = await step.evaluate((item) => ({
      icon: getComputedStyle(item.querySelector("svg") ?? item).color,
      text: getComputedStyle(document.body).color,
    }));
    expect(colours.icon).toBe(colours.text);
  }
});
