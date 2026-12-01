/** The keys of a shortcut, as a keydown event gives them. */
export type ShortcutKeys = Pick<
  KeyboardEvent,
  "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey" | "repeat" | "isComposing"
>;

/**
 * ⌘K on a Mac, Ctrl+K elsewhere, the shortcut search and command palettes use. With a modifier it is not a
 * single-key shortcut, so a speech user cannot set it off by accident (WCAG 2.1.4). A held key, Shift or Alt, or a
 * key pressed while an input method composes a word is not it.
 */
export function isChatShortcut(event: ShortcutKeys): boolean {
  return (
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    !event.shiftKey &&
    !event.repeat &&
    !event.isComposing &&
    event.key.toLowerCase() === "k"
  );
}

/** The shortcut as the visitor's keyboard labels it: Apple keyboards say ⌘, the others Ctrl. */
export function shortcutLabel(platform: string): string {
  return /mac|iphone|ipad|ipod/i.test(platform) ? "⌘K" : "Ctrl K";
}
