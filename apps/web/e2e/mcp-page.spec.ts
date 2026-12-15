import { cvToolNames } from "@mirelnan/ai";
import { expect, test } from "@playwright/test";
import { assessFitPromptInfo, mcpAddressLimits } from "@/features/mcp/catalog";

/*
 * The MCP server's documentation page, on the production build (CI builds it with MCP_ENABLED=true). The server itself
 * is covered by its unit tests and the route's e2e checks; this is the page a visitor reads.
 */

const endpoint = "https://mirelnan.dev/api/mcp";

test("shows the server's address and copies it", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "clipboard permissions are granted in Chromium only");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/mcp");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Use my CV from your AI assistant",
  );
  await expect(page.getByText(endpoint, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Copy the address" }).click();
  await expect(page.getByText("Copied.")).toBeAttached();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(endpoint);
});

// Owner decision (2026-12-15): only clients that connect from the visitor's own machine are set out. Claude's custom
// connectors and ChatGPT connect from their provider's cloud, where everyone shares one address and its limits.
test("sets out only the clients that connect from the visitor's machine", async ({ page }) => {
  await page.goto("/mcp");
  const connect = page.getByRole("region", { name: "Connect your assistant" });
  await expect(connect.getByRole("heading", { level: 3 })).toHaveText([
    "Claude Code",
    "VS Code (GitHub Copilot)",
  ]);
  await expect(page.getByText(/ChatGPT|custom connector/)).toHaveCount(0);
  await expect(page.getByRole("main")).toContainText(
    "An assistant that connects from its provider's cloud, rather than from your machine, shares one network address",
  );
  await page.goto("/");
  await expect(page.locator("#for-developers")).toContainText(
    "Connect Claude Code or VS Code to the CV through MCP.",
  );
});

test("each block of code copies its own text from the button in its corner", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "clipboard permissions are granted in Chromium only");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/mcp");
  const blocks = [
    ["Copy the Claude Code command", "Claude Code"],
    ["Copy the VS Code configuration", "VS Code (GitHub Copilot)"],
  ] as const;
  for (const [name, client] of blocks) {
    const article = page
      .getByRole("article")
      .filter({ has: page.getByRole("heading", { name: client }) });
    const button = article.getByRole("button", { name });
    await button.click();
    await expect(article.getByText("Copied.")).toBeAttached();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      await article.locator("pre").innerText(),
    );
    // The check mark goes back to the copy icon, and the line is emptied, so a second copy is announced again.
    await expect(article.getByText("Copied.")).toHaveCount(0, { timeout: 4000 });
  }
});

// Seen on a phone, 2026-12-15: the 44px touch button ran past the bottom of the one-line address block.
test("every copy button sits inside its block, at 44px on touch screens", async ({
  page,
  isMobile,
}) => {
  await page.goto("/mcp");
  const blocks = page.locator("pre");
  await expect(blocks).toHaveCount(3);
  for (const block of await blocks.all()) {
    const button = block.locator("xpath=following-sibling::button");
    const [outer, inner] = await Promise.all([block.boundingBox(), button.boundingBox()]);
    if (outer === null || inner === null) throw new Error("a block or its button is not shown");
    expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height);
    expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width);
    if (isMobile) expect(inner.height).toBeGreaterThanOrEqual(44);
  }
});

test("a refused clipboard says what to do instead, under the block", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => Promise.reject(new Error("denied")) },
    });
  });
  await page.goto("/mcp");
  await page.getByRole("button", { name: "Copy the Claude Code command" }).click();
  await expect(
    page.getByText("The browser refused the clipboard: select the text and copy it."),
  ).toBeVisible();
});

test("documents every tool the server registers, the resource and the prompt", async ({ page }) => {
  await page.goto("/mcp");
  const tools = page.getByRole("region", { name: "Tools" }).getByRole("heading", { level: 4 });
  expect(await tools.allInnerTexts()).toEqual(cvToolNames);
  await expect(page.getByRole("region", { name: "Resource" })).toContainText("cv://summary");
  await expect(page.getByRole("region", { name: "Prompt" })).toContainText("assess_fit");
  // Each client's setup carries the same address.
  await expect(
    page.getByText(`claude mcp add --transport http mirelnan-cv ${endpoint}`),
  ).toBeVisible();
});

test("the footer links the page after the accessibility statement; the header does not", async ({
  page,
  isMobile,
}) => {
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  expect((await footer.getByRole("link").allInnerTexts()).slice(-2)).toEqual([
    "Accessibility",
    "MCP server",
  ]);
  if (isMobile) await page.getByRole("button", { name: "Menu" }).click();
  const nav = page.getByRole("navigation", { name: "Sections" }).filter({ visible: true });
  await expect(nav.getByRole("link", { name: /MCP/ })).toHaveCount(0);
  if (isMobile) await page.keyboard.press("Escape");

  await footer.getByRole("link", { name: "MCP server" }).click();
  await expect(page).toHaveURL(/\/mcp$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

// Claude Code passes a prompt command's arguments split at spaces: a pasted description reached assess_fit as its
// first word (2026-12-15). The page says how to ask for a fit check there, and the prompt's lengths from its constant.
test("tells Claude Code users to paste a job description into a message", async ({ page }) => {
  await page.goto("/mcp");
  const claudeCode = page
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { name: "Claude Code" }) });
  await expect(claudeCode).toContainText(
    "For a fit check, paste the job description into a message.",
  );
  await expect(page.getByRole("region", { name: "Prompt" })).toContainText(
    `From ${assessFitPromptInfo.argument.minLength.toLocaleString("en-US")} to ${assessFitPromptInfo.argument.maxLength.toLocaleString("en-US")} characters.`,
  );
});

test("states the limits the route enforces, from the same constant", async ({ page }) => {
  await page.goto("/mcp");
  await expect(page.getByRole("region", { name: "Limits and privacy" })).toContainText(
    `${String(mcpAddressLimits.perMinute)} requests a minute and ${String(mcpAddressLimits.perDay)} a day`,
  );
});

test("nothing scrolls sideways at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/mcp");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);
});

test("is listed in the sitemap", async ({ request }) => {
  expect(await (await request.get("/sitemap.xml")).text()).toContain("https://mirelnan.dev/mcp");
});

// The home page's way in (2026-12-15): For developers, the last section, with the MCP server's card and the
// repository's, the latter in a new tab through ExternalLink (the new-tab checks of page.spec.ts cover its markup).
test("the home page's For developers section leads to this page and to the source code", async ({
  page,
}) => {
  await page.goto("/");
  const section = page.getByRole("region", { name: "For developers" });
  await expect(section.getByRole("heading", { level: 3 })).toHaveText([
    "Use my CV from your AI assistant",
    "Source code on GitHub ↗ (opens in a new tab)",
  ]);
  const repository = section.getByRole("link", {
    name: "Source code on GitHub (opens in a new tab)",
  });
  await expect(repository).toHaveAttribute("href", /^https:\/\/github\.com\//);
  await expect(repository).toHaveAttribute("target", "_blank");
  // One link per card, its name the title: each card is one target.
  await expect(section.getByRole("link")).toHaveCount(2);
  await section.getByRole("link", { name: "Use my CV from your AI assistant" }).click();
  await expect(page).toHaveURL(/\/mcp$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Use my CV from your AI assistant",
  );
});
