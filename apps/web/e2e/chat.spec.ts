import { expect, test, type Locator, type Page, type Route } from "@playwright/test";

/** The chat's own button: in the header from `sm` up, floating at the bottom right on phones (variant F). */
function chatButton(page: Page) {
  const phone = (page.viewportSize()?.width ?? 1280) < 640;
  return phone
    ? // Last in the page: after the hero's button of the same name.
      page.getByRole("button", { name: "Ask about me" }).last()
    : page.getByRole("banner").getByRole("button", { name: "Ask about me" });
}

/**
 * The chat panel, against the production build with CHAT_ENABLED=true (CI and previews). `/api/chat` is replaced by
 * a fake in every test: the browser's side is under test, never the model, so CI needs no API key and spends nothing.
 */

/** A signed answer as the route returns it; the browser must send it back untouched. */
const signedAnswer = (content: string, position: number) => ({
  role: "assistant",
  conversationId: "3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f",
  content,
  tools: ["list_experiences"],
  position,
  issuedAt: "2026-11-26T10:00:00.000Z",
  expiresAt: "2026-11-26T10:15:00.000Z",
  signature: "a".repeat(64),
});

const firstAnswer = signedAnswer(
  "Mirel's most recent role was Senior Frontend Engineer at JWP Connatix.",
  1,
);

/** Answers every chat request with `reply`, and records the bodies the page sent. */
async function fakeChat(
  page: Page,
  reply: (body: { messages: unknown[] }) => { status: number; json: unknown },
): Promise<{ messages: unknown[] }[]> {
  const sent: { messages: unknown[] }[] = [];
  await page.route("**/api/chat", async (route: Route) => {
    const body = route.request().postDataJSON() as { messages: unknown[] };
    sent.push(body);
    const { status, json } = reply(body);
    await route.fulfill({ status, json });
  });
  return sent;
}

async function openChat(page: Page) {
  await page.goto("/");
  await chatButton(page).click();
  return page.getByRole("dialog", { name: "Ask about me" });
}

async function ask(page: Page, question: string) {
  const dialog = page.getByRole("dialog", { name: "Ask about me" });
  await dialog.getByRole("textbox", { name: "Your question" }).fill(question);
  await dialog.getByRole("button", { name: "Send" }).click();
}

test("opens from the header, moves focus to the question field, and closes with Escape", async ({
  page,
}) => {
  const dialog = await openChat(page);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("textbox", { name: "Your question" })).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  // Focus goes back to what opened the panel (WCAG 2.4.3).
  await expect(chatButton(page)).toBeFocused();
});

test("opens from the hero too, and gives focus back to the hero's button when closed", async ({
  page,
}) => {
  await page.goto("/");
  const heroButton = page.getByRole("main").getByRole("button", { name: "Ask about me" });
  await heroButton.click();
  const dialog = page.getByRole("dialog", { name: "Ask about me" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("textbox", { name: "Your question" })).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  // Back to the button that opened it, not the header's (WCAG 2.4.3).
  await expect(heroButton).toBeFocused();
});

test("opens and closes with Ctrl+K or ⌘K, from anywhere on the page", async ({ page }) => {
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "Ask about me" });
  const download = page.getByRole("link", { name: /Download CV/ });
  await download.focus();

  await page.keyboard.press("Control+k");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("textbox", { name: "Your question" })).toBeFocused();
  // Pressed again inside the panel, it closes it, and focus goes back where it was.
  await page.keyboard.press("Control+k");
  await expect(dialog).toBeHidden();
  await expect(download).toBeFocused();

  await page.keyboard.press("Meta+k");
  await expect(dialog).toBeVisible();
});

test("ignores the shortcut with Shift, and names it on the header's button", async ({
  page,
  isMobile,
}) => {
  await page.goto("/");
  await page.keyboard.press("Control+Shift+k");
  // Past the opening animation: nothing opened.
  await page.waitForTimeout(600);
  await expect(page.getByRole("dialog", { name: "Ask about me" })).toHaveCount(0);

  const trigger = page.getByRole("banner").getByRole("button", { name: "Ask about me" });
  // On phones the header's button is hidden (the floating one takes its place); from `sm` up it names the shortcut.
  test.skip(isMobile, "the header's chat button is for wider screens");
  await expect(trigger).toHaveAttribute("aria-keyshortcuts", "Meta+K Control+K");
  // The visible hint is filled in after hydration and never changes the button's name.
  await expect(trigger.locator("kbd")).toHaveText(/^(⌘K|Ctrl K)$/);
  await expect(trigger).toHaveAccessibleName("Ask about me");
});

test("on phones, a floating button opens the chat instead of the header's, and gets focus back", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "the floating button is for phones");
  await page.goto("/");
  const header = page.getByRole("banner").getByRole("button", { name: "Ask about me" });
  await expect(header).toBeHidden();
  const floating = chatButton(page);
  await expect(floating).toBeVisible();
  // It stays in view down the page, the point of it.
  await page.getByRole("heading", { name: "Experience" }).scrollIntoViewIfNeeded();
  await expect(floating).toBeInViewport();

  await floating.click();
  const dialog = page.getByRole("dialog", { name: "Ask about me" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(floating).toBeFocused();
});

test("on phones, the menu offers the chat last, and the panel opens once the menu has closed", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "below sm the header has no room for the chat's button");
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Menu" });
  await trigger.click();
  const menu = page.getByRole("dialog", { name: "Menu" });
  const item = menu.getByRole("button", { name: "Ask about me" });
  await expect(item).toBeVisible();
  await expect(menu.getByRole("separator")).toBeVisible();
  // The same spacing as the sections above the rule: a list item like the page links, not a block of its own.
  const gapAfter = async (above: string, below: Locator) => {
    const [top, bottom] = await Promise.all([
      menu.getByRole("link", { name: above, exact: true }).boundingBox(),
      below.boundingBox(),
    ]);
    return (bottom?.y ?? 0) - ((top?.y ?? 0) + (top?.height ?? 0));
  };
  // The first two sections in the menu (their order since 2026-12-15).
  const sectionsGap = await gapAfter("Highlights", menu.getByRole("link", { name: "How I work" }));
  const above =
    (await menu.getByRole("link", { name: "Job match" }).count()) > 0 ? "Job match" : null;
  if (above !== null) expect(await gapAfter(above, item)).toBeCloseTo(sectionsGap, 0);

  await item.click();
  await expect(menu).toBeHidden();
  const chat = page.getByRole("dialog", { name: "Ask about me" });
  await expect(chat).toBeVisible();
  await expect(chat.getByRole("textbox", { name: "Your question" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(chat).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("between sm and lg the menu leaves the chat to the header's button", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a width set on the desktop project");
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Menu" }).click();
  await expect(
    page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: "Ask about me" }),
  ).toBeHidden();
  // The open menu makes the rest of the page inert: closed, the header's button is there.
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("banner").getByRole("button", { name: "Ask about me" }).first(),
  ).toBeVisible();
});

test("on wider screens, the header's button opens the chat and there is no floating one", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the header's chat button is for wider screens");
  await page.goto("/");
  await expect(
    page.getByRole("banner").getByRole("button", { name: "Ask about me" }),
  ).toBeVisible();
  // The hero's button and the header's: the floating one is not shown.
  await expect(
    page.getByRole("button", { name: "Ask about me" }).filter({ visible: true }),
  ).toHaveCount(2);
});

test("the hero offers the CV and the chat, then the ways to get in touch as links", async ({
  page,
}) => {
  await page.goto("/");
  const hero = page.getByRole("main").locator("section").first();
  await expect(hero.getByRole("link", { name: /Download CV/ })).toBeVisible();
  await expect(hero.getByRole("button", { name: "Ask about me" })).toBeVisible();
  await expect(hero.getByRole("link", { name: "Email" })).toHaveAttribute("href", /^mailto:/);
  const linkedIn = hero.getByRole("link", { name: /LinkedIn/ });
  await expect(linkedIn).toHaveAttribute("target", "_blank");
  await expect(linkedIn).toHaveAccessibleName("LinkedIn (opens in a new tab)");
});

test("shows the question and the answer in the conversation log", async ({ page }) => {
  await fakeChat(page, () => ({ status: 200, json: { answer: firstAnswer } }));
  const dialog = await openChat(page);

  await ask(page, "Where does Mirel work?");

  const log = dialog.getByRole("log", { name: "Conversation" });
  await expect(log).toContainText("Where does Mirel work?");
  await expect(log).toContainText("most recent role was Senior Frontend Engineer");
  // The field is emptied and ready for the next question.
  await expect(dialog.getByRole("textbox", { name: "Your question" })).toHaveValue("");
});

test("sends the signed answer back unchanged with the next question", async ({ page }) => {
  const sent = await fakeChat(page, (body) => ({
    status: 200,
    json: { answer: signedAnswer("He worked there from March 2023.", body.messages.length) },
  }));
  await openChat(page);

  await ask(page, "Where does Mirel work?");
  await expect(page.getByRole("log", { name: "Conversation" })).toContainText(
    "He worked there from March 2023.",
  );
  await ask(page, "Since when?");
  await expect.poll(() => sent.length).toBe(2);

  expect(sent[1]).toEqual({
    messages: [
      { role: "user", content: "Where does Mirel work?" },
      signedAnswer("He worked there from March 2023.", 1),
      { role: "user", content: "Since when?" },
    ],
  });
});

test("says it is thinking while the answer is on its way, and lets the visitor send nothing meanwhile", async ({
  page,
}) => {
  let release: () => void = () => undefined;
  const answered = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/chat", async (route) => {
    await answered;
    await route.fulfill({ status: 200, json: { answer: firstAnswer } });
  });
  const dialog = await openChat(page);

  await ask(page, "Where does Mirel work?");
  await expect(dialog.getByRole("status")).toHaveText(/thinking/i);
  await expect(dialog.getByRole("button", { name: "Send" })).toBeDisabled();
  // The question leaves the field as soon as it is sent: it is already in the conversation.
  await expect(dialog.getByRole("textbox", { name: "Your question" })).toHaveValue("");
  await expect(dialog.getByRole("log", { name: "Conversation" })).toContainText(
    "Where does Mirel work?",
  );

  release();
  await expect(dialog.getByRole("log", { name: "Conversation" })).toContainText(
    firstAnswer.content,
  );
  // The status region stays in the page, emptied, so the next "Thinking…" is announced too.
  await expect(dialog.getByRole("status")).toHaveText("");
  // The field is still empty, so Send waits for the next question.
  await expect(dialog.getByRole("button", { name: "Send" })).toBeDisabled();
  await dialog.getByRole("textbox", { name: "Your question" }).fill("And before that?");
  await expect(dialog.getByRole("button", { name: "Send" })).toBeEnabled();
});

test("counts the seconds while it thinks, and removes the count with the answer", async ({
  page,
}) => {
  let release: () => void = () => undefined;
  const answered = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/chat", async (route) => {
    await answered;
    await route.fulfill({ status: 200, json: { answer: firstAnswer } });
  });
  const dialog = await openChat(page);
  const elapsed = dialog.getByText(/^\d+\.\ds$/);

  await ask(page, "Where does Mirel work?");
  await expect(elapsed).toBeVisible();
  // It counts: a second later it no longer reads 0.x s.
  await expect(elapsed).toHaveText(/^[1-9]\d*\.\ds$/, { timeout: 3_000 });
  // Seen, not heard: a screen reader hears "Thinking…" once, not a number every tenth of a second.
  await expect(elapsed).toHaveAttribute("aria-hidden", "true");
  await expect(dialog.getByRole("status")).toHaveText(/^thinking…$/i);

  release();
  await expect(dialog.getByRole("log", { name: "Conversation" })).toContainText(
    firstAnswer.content,
  );
  await expect(elapsed).toHaveCount(0);
});

test("starts the count from zero for the next question", async ({ page }) => {
  let release: () => void = () => undefined;
  await page.route("**/api/chat", async (route) => {
    await new Promise<void>((resolve) => {
      release = resolve;
    });
    await route.fulfill({ status: 200, json: { answer: firstAnswer } });
  });
  const dialog = await openChat(page);
  const elapsed = dialog.getByText(/^\d+\.\ds$/);

  await ask(page, "Where does Mirel work?");
  await expect(elapsed).toHaveText(/^[1-9]\d*\.\ds$/, { timeout: 3_000 });
  release();
  await expect(elapsed).toHaveCount(0);

  await ask(page, "And before that?");
  await expect(elapsed).toHaveText(/^0\.\ds$/);
  release();
});

test("offers questions to try, and sends the one pressed", async ({ page }) => {
  const sent = await fakeChat(page, () => ({ status: 200, json: { answer: firstAnswer } }));
  const dialog = await openChat(page);
  const suggestions = dialog.getByRole("group", { name: "Try asking" });

  await expect(suggestions.getByRole("button")).toHaveText([
    "How do you work with AI tools?",
    "How long have you worked with Angular?",
  ]);
  await suggestions.getByRole("button", { name: "How do you work with AI tools?" }).click();

  const log = dialog.getByRole("log", { name: "Conversation" });
  await expect(log).toContainText("How do you work with AI tools?");
  await expect(log).toContainText(firstAnswer.content);
  expect(sent.at(-1)?.messages.at(-1)).toEqual({
    role: "user",
    content: "How do you work with AI tools?",
  });
});

test("keeps what the visitor is typing when a suggestion is sent", async ({ page }) => {
  await fakeChat(page, () => ({ status: 200, json: { answer: firstAnswer } }));
  const dialog = await openChat(page);
  const field = dialog.getByRole("textbox", { name: "Your question" });

  await field.fill("Which frameworks");
  await dialog
    .getByRole("group", { name: "Try asking" })
    .getByRole("button", { name: "How long have you worked with Angular?" })
    .click();

  await expect(dialog.getByRole("log", { name: "Conversation" })).toContainText(
    firstAnswer.content,
  );
  await expect(field).toHaveValue("Which frameworks");
});

test("offers suggestions only while the conversation is empty, and again after a new one", async ({
  page,
}) => {
  let release: () => void = () => undefined;
  await page.route("**/api/chat", async (route) => {
    await new Promise<void>((resolve) => {
      release = resolve;
    });
    await route.fulfill({ status: 200, json: { answer: firstAnswer } });
  });
  const dialog = await openChat(page);
  const suggestions = dialog.getByRole("group", { name: "Try asking" });
  const log = dialog.getByRole("log", { name: "Conversation" });

  await suggestions.getByRole("button", { name: "How do you work with AI tools?" }).click();
  // Gone as soon as one is pressed, not only once the answer arrives.
  await expect(suggestions).toHaveCount(0);
  release();
  await expect(log).toContainText(firstAnswer.content);
  await expect(suggestions).toHaveCount(0);

  await dialog.getByRole("button", { name: "New conversation", exact: true }).click();
  await expect(suggestions).toBeVisible();

  // A typed question ends them too.
  await ask(page, "Where does Mirel work?");
  await expect(suggestions).toHaveCount(0);
  release();
  await expect(log).toContainText(firstAnswer.content);
  await expect(suggestions).toHaveCount(0);
});

test("fits a 320px screen: nothing in the panel scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  // The longest chip label in the data, so the sources list must wrap too.
  await fakeChat(page, () => ({ status: 200, json: { answer: firstAnswer, sources } }));
  const dialog = await openChat(page);

  // The longest suggestion is wider than 320px on one line: it must wrap, not push the panel wider.
  const overflows = () => dialog.evaluate((panel) => panel.scrollWidth > panel.clientWidth);
  expect(await overflows()).toBe(false);
  await ask(page, "Where does Mirel work?");
  await expect(dialog.getByRole("list", { name: "Sources" })).toBeVisible();
  expect(await overflows()).toBe(false);
});

test("on a phone, keeps the header to the title and the field to one line, with every name kept", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const dialog = await openChat(page);

  // The description moves from the header into the conversation, and is still the dialog's description.
  await expect(dialog).toHaveAccessibleDescription("Answers come only from Mirel's CV.");
  await expect(dialog.locator("[data-slot=sheet-description]")).toBeHidden();
  // "Try asking" is not shown, but the group still has its name for a screen reader.
  const label = await dialog.getByText("Try asking", { exact: true }).boundingBox();
  expect(label?.width ?? 0).toBeLessThanOrEqual(1);
  await expect(dialog.getByRole("group", { name: "Try asking" })).toBeVisible();
  // One line, as tall as the Send button next to it.
  const field = await dialog.getByRole("textbox", { name: "Your question" }).boundingBox();
  expect(field?.height ?? 0).toBeLessThanOrEqual(48);
});

test("on a wide screen, shows the description in the header and the label above the suggestions", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const dialog = await openChat(page);

  await expect(dialog).toHaveAccessibleDescription("Answers come only from Mirel's CV.");
  await expect(dialog.locator("[data-slot=sheet-description]")).toBeVisible();
  const label = await dialog.getByText("Try asking", { exact: true }).boundingBox();
  expect(label?.width ?? 0).toBeGreaterThan(1);
});

/** Source links as the route sends them next to the answer (ADR 0016), for records the seeded CV has. */
const sources = [
  {
    label: "JWP Connatix · Senior Frontend Engineer (Angular, React)",
    href: "/#experience-jwp-connatix",
  },
  { label: "Angular", href: "/?skill=angular#skills" },
];

async function askWithSources(page: Page) {
  await fakeChat(page, () => ({ status: 200, json: { answer: firstAnswer, sources } }));
  const dialog = await openChat(page);
  await ask(page, "Where does Mirel work?");
  return dialog;
}

test("lists the answer's sources as links under it", async ({ page }) => {
  const dialog = await askWithSources(page);
  const list = dialog.getByRole("list", { name: "Sources" });
  await expect(list.getByRole("link")).toHaveText([
    "JWP Connatix · Senior Frontend Engineer (Angular, React)",
    "Angular",
  ]);
  await expect(dialog.getByText("check the linked sources")).toBeVisible();
});

test("marks every source as a link with an arrow, kept out of its name", async ({ page }) => {
  const dialog = await askWithSources(page);
  const links = dialog.getByRole("list", { name: "Sources" }).getByRole("link");
  // Preview, 2026-12-01: without it the chips read as tags. The name stays the label alone.
  await expect(links.first()).toHaveAccessibleName(
    "JWP Connatix · Senior Frontend Engineer (Angular, React)",
  );
  for (const link of await links.all()) {
    await expect(link.locator("svg[aria-hidden='true']")).toHaveCount(1);
  }
});

test("shows no sources list for an answer without sources", async ({ page }) => {
  await fakeChat(page, () => ({ status: 200, json: { answer: firstAnswer } }));
  const dialog = await openChat(page);
  await ask(page, "Where does Mirel work?");
  await expect(dialog.getByRole("log", { name: "Conversation" })).toContainText("most recent role");
  await expect(dialog.getByRole("list", { name: "Sources" })).toHaveCount(0);
});

test("following a role closes the panel, moves focus to the role, and keeps the conversation", async ({
  page,
}) => {
  const dialog = await askWithSources(page);
  await dialog.getByRole("link", { name: /^JWP Connatix/ }).click();

  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/#experience-jwp-connatix$/);
  // The next Tab continues from the role, not from the header button that opened the panel.
  await expect(page.locator("#experience-jwp-connatix")).toBeFocused();
  await expect(page.locator("#experience-jwp-connatix")).toBeInViewport();

  await chatButton(page).click();
  await expect(dialog.getByRole("log", { name: "Conversation" })).toContainText("most recent role");
});

test("following a skill selects it without reloading the page", async ({ page }) => {
  const dialog = await askWithSources(page);
  await dialog.getByRole("link", { name: "Angular", exact: true }).click();

  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/\?skill=angular#skills$/);
  await expect(page.getByRole("button", { name: /^Angular/, pressed: true })).toBeVisible();
  // A reload would have lost the conversation: it is still there.
  await chatButton(page).click();
  await expect(dialog.getByRole("log", { name: "Conversation" })).toContainText("most recent role");
});

// A role that ended more than ten years ago sits in the closed "Earlier experience" disclosure.
test("following an earlier role opens the disclosure it sits in, and focuses the role", async ({
  page,
}) => {
  const earlier = {
    label: "CN Group CZ s.r.o. (now Ciklum) · Full Stack Developer",
    href: "/#experience-cn-group",
  };
  await fakeChat(page, () => ({ status: 200, json: { answer: firstAnswer, sources: [earlier] } }));
  const dialog = await openChat(page);
  await ask(page, "Where did Mirel work before 2016?");
  await dialog.getByRole("link", { name: /^CN Group/ }).click();

  await expect(dialog).toBeHidden();
  const role = page.locator("#experience-cn-group");
  await expect(role).toBeVisible();
  await expect(role).toBeFocused();
  await expect(role).toBeInViewport();
});

test("after a followed chip, the panel closed with Escape gives focus back to its button", async ({
  page,
}) => {
  const dialog = await askWithSources(page);
  await dialog.getByRole("link", { name: /^JWP Connatix/ }).click();
  await expect(dialog).toBeHidden();

  await chatButton(page).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(chatButton(page)).toBeFocused();
});

test("after a followed chip, the panel reopened with Ctrl+K gives focus back to where the visitor was", async ({
  page,
}) => {
  const dialog = await askWithSources(page);
  await dialog.getByRole("link", { name: /^JWP Connatix/ }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("#experience-jwp-connatix")).toBeFocused();
  // The visitor moves on before opening the panel again.
  const download = page.getByRole("link", { name: /Download CV/ });
  await download.focus();

  // Opened by the shortcut, the panel never passes through its own open handler: the followed chip must be
  // forgotten anyway, or closing it would send focus back to the old chip's target.
  await page.keyboard.press("Control+k");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(download).toBeFocused();
});

test("a chip opened in a new tab leaves the panel open", async ({ page, context, isMobile }) => {
  test.skip(isMobile, "a phone has no modifier keys");
  const dialog = await askWithSources(page);
  const opened = context.waitForEvent("page");
  await dialog
    .getByRole("link", { name: "Angular", exact: true })
    .click({ modifiers: ["ControlOrMeta"] });
  await (await opened).close();
  // A panel that is closing stays visible while it slides out: wait past the animation, then check it is still open.
  // The only fixed wait in this file, because what is checked is that nothing happens.
  await page.waitForTimeout(600);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("textbox", { name: "Your question" })).toBeEditable();
});

test("the sources are reachable with the keyboard, after the answer", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "keyboard navigation is checked on the desktop project");
  const dialog = await askWithSources(page);
  const first = dialog.getByRole("link", { name: /^JWP Connatix/ });
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.locator("#experience-jwp-connatix")).toBeFocused();
});

test("renders the model's text as text, never as markup", async ({ page }) => {
  const markup = "<img src=x onerror=\"document.title='pwned'\"><b>bold</b>";
  await fakeChat(page, () => ({ status: 200, json: { answer: signedAnswer(markup, 1) } }));
  const dialog = await openChat(page);

  await ask(page, "Say something");

  await expect(dialog.getByRole("log", { name: "Conversation" })).toContainText(markup);
  await expect(dialog.locator("img")).toHaveCount(0);
  await expect(page).not.toHaveTitle("pwned");
});

test("shows the server's line when the visitor asks too often, as an alert", async ({ page }) => {
  // The per-minute limit's own line (2026-12-01): the visitor learns to wait a minute, not to give up.
  const line = "You've asked several questions in a row. Try again in a minute.";
  await fakeChat(page, () => ({ status: 429, json: { error: line } }));
  const dialog = await openChat(page);

  await ask(page, "Where does Mirel work?");

  await expect(dialog.getByRole("alert")).toHaveText(line);
  // The question comes back to the field, so the visitor can send it again later.
  await expect(dialog.getByRole("textbox", { name: "Your question" })).toHaveValue(
    "Where does Mirel work?",
  );
});

test("keeps what the visitor typed while waiting when the question fails", async ({ page }) => {
  let release: () => void = () => undefined;
  const answered = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/chat", async (route) => {
    await answered;
    await route.fulfill({ status: 429, json: { error: "Too many requests. Try again later." } });
  });
  const dialog = await openChat(page);
  const field = dialog.getByRole("textbox", { name: "Your question" });

  await ask(page, "Where does Mirel work?");
  await field.fill("And before that?");
  release();

  await expect(dialog.getByRole("alert")).toHaveText("Too many requests. Try again later.");
  // The failed question does not overwrite the new one.
  await expect(field).toHaveValue("And before that?");
});

test("shows a generic line when the network fails", async ({ page }) => {
  await page.route("**/api/chat", (route) => route.abort("failed"));
  const dialog = await openChat(page);

  await ask(page, "Where does Mirel work?");

  await expect(dialog.getByRole("alert")).toHaveText(
    "The chat is unavailable right now. Try again later.",
  );
});

test("offers a new conversation when the server says this one can no longer continue", async ({
  page,
}) => {
  let calls = 0;
  const sent = await fakeChat(page, () => {
    calls++;
    return calls === 2
      ? {
          status: 400,
          json: { error: "This conversation can no longer continue. Start a new one." },
        }
      : { status: 200, json: { answer: firstAnswer } };
  });
  const dialog = await openChat(page);
  const log = dialog.getByRole("log", { name: "Conversation" });
  const field = dialog.getByRole("textbox", { name: "Your question" });
  await ask(page, "Where does Mirel work?");
  await expect(log).toContainText("most recent role");
  await ask(page, "Since when?");
  await expect(dialog.getByRole("alert")).toHaveText(
    "This conversation can no longer continue. Start a new one.",
  );
  // One way out, next to the line that asks for it (preview, 2026-12-01: the line had no action of its own).
  await expect(dialog.getByRole("button", { name: "New conversation", exact: true })).toHaveCount(
    0,
  );

  await dialog.getByRole("button", { name: "Start a new conversation" }).click();

  await expect(log).not.toContainText("most recent role");
  await expect(dialog.getByRole("alert")).toBeHidden();
  await expect(dialog.getByRole("button", { name: "Start a new conversation" })).toHaveCount(0);
  // The question that could not be sent stays, ready for the new conversation.
  await expect(field).toHaveValue("Since when?");
  await expect(field).toBeFocused();
  await dialog.getByRole("button", { name: "Send" }).click();
  await expect(log).toContainText("most recent role");
  expect(sent.at(-1)?.messages).toEqual([{ role: "user", content: "Since when?" }]);
});

test("offers a new conversation when this one is full, and keeps the question typed", async ({
  page,
}) => {
  await fakeChat(page, (body) => ({
    status: 200,
    json: { answer: signedAnswer(`Answer ${String(body.messages.length)}.`, body.messages.length) },
  }));
  const dialog = await openChat(page);
  const field = dialog.getByRole("textbox", { name: "Your question" });
  const log = dialog.getByRole("log", { name: "Conversation" });
  // At most 19 messages ending with a question (chatLimits.maxMessages): ten questions fill it.
  for (let question = 1; question <= 10; question++) {
    await ask(page, `Question ${String(question)}?`);
    await expect(log).toContainText(`Answer ${String(question * 2 - 1)}.`);
  }
  await expect(dialog.getByRole("status")).toHaveText(
    "This conversation has reached its limit. Start a new one to ask more.",
  );
  await expect(dialog.getByRole("button", { name: "New conversation", exact: true })).toHaveCount(
    0,
  );
  await field.fill("And before that?");
  await expect(dialog.getByRole("button", { name: "Send" })).toBeDisabled();

  await dialog.getByRole("button", { name: "Start a new conversation" }).click();

  await expect(log).not.toContainText("Answer 1.");
  await expect(dialog.getByRole("status")).toHaveText("");
  await expect(field).toHaveValue("And before that?");
  await expect(dialog.getByRole("button", { name: "Send" })).toBeEnabled();
});

test("a new conversation empties the field too", async ({ page }) => {
  await fakeChat(page, () => ({ status: 200, json: { answer: firstAnswer } }));
  const dialog = await openChat(page);
  const field = dialog.getByRole("textbox", { name: "Your question" });
  await ask(page, "Where does Mirel work?");
  await expect(dialog.getByRole("log", { name: "Conversation" })).toContainText("most recent role");
  // Preview, 2026-12-01: a follow-up typed for the old conversation stayed in the field of the new one.
  await field.fill("Since when?");

  await dialog.getByRole("button", { name: "New conversation", exact: true }).click();

  await expect(field).toHaveValue("");
  await expect(field).toBeFocused();
});

/** A long answer, so a few questions make the conversation taller than the panel. */
const longAnswer = (position: number) =>
  signedAnswer(
    `Answer ${String(position)}. ` + "Mirel worked on the content management suite. ".repeat(12),
    position,
  );

/** Whether the element's top edge is inside the conversation's visible area. */
async function topInView(log: Locator, element: Locator): Promise<boolean> {
  const logBox = await log.boundingBox();
  const box = await element.boundingBox();
  if (logBox === null || box === null) {
    return false;
  }
  return box.y >= logBox.y - 1 && box.y < logBox.y + logBox.height;
}

test.describe("scrolling the conversation", () => {
  test.use({ reducedMotion: "reduce" });

  test("brings each new question and its answer into view", async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 640 });
    await fakeChat(page, (body) => ({
      status: 200,
      json: { answer: longAnswer(body.messages.length) },
    }));
    const dialog = await openChat(page);
    const log = dialog.getByRole("log", { name: "Conversation" });
    for (let question = 1; question <= 3; question++) {
      await ask(page, `Question ${String(question)}?`);
      await expect(log).toContainText(`Answer ${String(question * 2 - 1)}.`);
    }
    expect(await log.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);

    // Preview, 2026-12-01: the newest exchange stayed below the fold. Its question sits at the top.
    await expect.poll(() => topInView(log, log.getByText("Question 3?"))).toBe(true);
    await expect.poll(() => topInView(log, log.getByText("Answer 5."))).toBe(true);
    await expect.poll(() => topInView(log, log.getByText("Question 1?"))).toBe(false);
  });

  test("leaves the conversation where the visitor scrolled while waiting", async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 640 });
    let release: () => void = () => undefined;
    await page.route("**/api/chat", async (route) => {
      const { messages } = route.request().postDataJSON() as { messages: unknown[] };
      if (messages.length >= 5) {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
      await route.fulfill({ status: 200, json: { answer: longAnswer(messages.length) } });
    });
    const dialog = await openChat(page);
    const log = dialog.getByRole("log", { name: "Conversation" });
    for (let question = 1; question <= 2; question++) {
      await ask(page, `Question ${String(question)}?`);
      await expect(log).toContainText(`Answer ${String(question * 2 - 1)}.`);
    }
    await ask(page, "Question 3?");
    await expect(dialog.getByRole("status")).toHaveText(/thinking/i);
    // The visitor scrolls back to the first answer to reread it.
    await log.dispatchEvent("wheel");
    await log.evaluate((element) => {
      element.scrollTop = 0;
    });

    release();
    await expect(log).toContainText("Answer 5.");
    // Past the time a scroll would take: nothing moved them.
    await page.waitForTimeout(600);
    expect(await log.evaluate((element) => element.scrollTop)).toBe(0);
  });

  test("opens again on the newest exchange", async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 640 });
    await fakeChat(page, (body) => ({
      status: 200,
      json: { answer: longAnswer(body.messages.length) },
    }));
    const dialog = await openChat(page);
    const log = dialog.getByRole("log", { name: "Conversation" });
    for (let question = 1; question <= 3; question++) {
      await ask(page, `Question ${String(question)}?`);
      await expect(log).toContainText(`Answer ${String(question * 2 - 1)}.`);
    }

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await chatButton(page).click();

    // Preview, 2026-12-01: the panel reopened at the top of a long conversation.
    await expect.poll(() => topInView(log, log.getByText("Question 3?"))).toBe(true);
    await expect.poll(() => topInView(log, log.getByText("Question 1?"))).toBe(false);
  });
});

test("does not send an empty question", async ({ page }) => {
  const sent = await fakeChat(page, () => ({ status: 200, json: { answer: firstAnswer } }));
  const dialog = await openChat(page);

  await dialog.getByRole("textbox", { name: "Your question" }).fill("   ");

  await expect(dialog.getByRole("button", { name: "Send" })).toBeDisabled();
  expect(sent).toHaveLength(0);
});

test("sends with Enter and keeps Shift+Enter for a new line", async ({ page }) => {
  const sent = await fakeChat(page, () => ({ status: 200, json: { answer: firstAnswer } }));
  const dialog = await openChat(page);
  const field = dialog.getByRole("textbox", { name: "Your question" });

  await field.fill("Where does");
  await field.press("Shift+Enter");
  await field.pressSequentially("Mirel work?");
  await field.press("Enter");

  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]?.messages).toEqual([{ role: "user", content: "Where does\nMirel work?" }]);
});
