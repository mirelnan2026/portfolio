"use client";

import { MessageCircleIcon } from "lucide-react";
import { useChatOpen } from "../chat-open";

/**
 * The chat's own button on phones (below `sm`), floating at the bottom right, so the chat stays one tap away at any
 * scroll position without a button in the narrow header (variant F of the design canvas). From `sm` up the header's
 * button and ⌘K take its place. Same name as the other two ways in (WCAG 3.2.4). While the panel is open its overlay
 * covers this button; closing the panel gives focus back here. 56px, over the safe area at the bottom. More translucent
 * than the sticky header (60%, a stronger blur keeps the icon clear over text), so it weighs little over the text it
 * floats on; solid when more contrast is asked for.
 */
export function ChatFab() {
  const { setOpen } = useChatOpen();
  return (
    <button
      type="button"
      aria-label="Ask about me"
      aria-haspopup="dialog"
      onClick={() => {
        setOpen(true);
      }}
      className="fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-40 flex size-14 cursor-pointer items-center justify-center rounded-full border border-input bg-background/60 text-foreground shadow-md backdrop-blur-md contrast-more:bg-background sm:hidden"
    >
      <MessageCircleIcon aria-hidden="true" className="size-6" />
    </button>
  );
}
