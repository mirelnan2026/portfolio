import { cvToolNames } from "@mirelnan/ai";
import { expect, test } from "@playwright/test";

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
  await expect(page.getByText("Copied.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(endpoint);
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
