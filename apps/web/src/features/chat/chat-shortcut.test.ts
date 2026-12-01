import { describe, expect, it } from "vitest";
import { isChatShortcut, shortcutLabel, type ShortcutKeys } from "./chat-shortcut";

const keys = (overrides: Partial<ShortcutKeys>): ShortcutKeys => ({
  key: "k",
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  repeat: false,
  isComposing: false,
  ...overrides,
});

describe("isChatShortcut", () => {
  it.each([
    ["⌘K", keys({ metaKey: true })],
    ["Ctrl+K", keys({ ctrlKey: true })],
    ["Ctrl+K with Caps Lock", keys({ ctrlKey: true, key: "K" })],
  ])("opens the chat with %s", (_name, event) => {
    expect(isChatShortcut(event)).toBe(true);
  });

  it.each([
    ["K alone, which a speech user could say (WCAG 2.1.4)", keys({})],
    ["Ctrl+Shift+K", keys({ ctrlKey: true, shiftKey: true })],
    ["Ctrl+Alt+K", keys({ ctrlKey: true, altKey: true })],
    ["a held ⌘K", keys({ metaKey: true, repeat: true })],
    ["⌘K while an input method composes a word", keys({ metaKey: true, isComposing: true })],
    ["Ctrl+J", keys({ ctrlKey: true, key: "j" })],
  ])("ignores %s", (_name, event) => {
    expect(isChatShortcut(event)).toBe(false);
  });
});

describe("shortcutLabel", () => {
  it.each(["macOS", "MacIntel", "iPhone", "iPad"])("says ⌘K on %s", (platform) => {
    expect(shortcutLabel(platform)).toBe("⌘K");
  });

  it.each(["Windows", "Win32", "Linux x86_64", "Android", ""])("says Ctrl K on %s", (platform) => {
    expect(shortcutLabel(platform)).toBe("Ctrl K");
  });
});
