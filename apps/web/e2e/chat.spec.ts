import { expect, test, type Page, type Route } from "@playwright/test";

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
  await page.getByRole("button", { name: "Ask about me" }).click();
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
  await expect(page.getByRole("button", { name: "Ask about me" })).toBeFocused();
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

  await dialog.getByRole("button", { name: "New conversation" }).click();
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

  await page.getByRole("button", { name: "Ask about me" }).click();
  await expect(dialog.getByRole("log", { name: "Conversation" })).toContainText("most recent role");
});

test("following a skill selects it without reloading the page", async ({ page }) => {
  const dialog = await askWithSources(page);
  await dialog.getByRole("link", { name: "Angular", exact: true }).click();

  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/\?skill=angular#skills$/);
  await expect(page.getByRole("button", { name: /^Angular/, pressed: true })).toBeVisible();
  // A reload would have lost the conversation: it is still there.
  await page.getByRole("button", { name: "Ask about me" }).click();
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

  await page.getByRole("button", { name: "Ask about me" }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Ask about me" })).toBeFocused();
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
  await fakeChat(page, () => ({
    status: 429,
    json: { error: "Too many requests. Try again later." },
  }));
  const dialog = await openChat(page);

  await ask(page, "Where does Mirel work?");

  await expect(dialog.getByRole("alert")).toHaveText("Too many requests. Try again later.");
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
  await fakeChat(page, () => {
    calls++;
    return calls === 1
      ? { status: 200, json: { answer: firstAnswer } }
      : {
          status: 400,
          json: { error: "This conversation can no longer continue. Start a new one." },
        };
  });
  const dialog = await openChat(page);
  await ask(page, "Where does Mirel work?");
  await expect(dialog.getByRole("log", { name: "Conversation" })).toContainText("most recent role");
  await ask(page, "Since when?");

  await dialog.getByRole("button", { name: "New conversation" }).click();

  await expect(dialog.getByRole("log", { name: "Conversation" })).not.toContainText(
    "most recent role",
  );
  await expect(dialog.getByRole("alert")).toBeHidden();
  await expect(dialog.getByRole("textbox", { name: "Your question" })).toBeFocused();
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
