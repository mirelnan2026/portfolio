"use client";

import { cn } from "cn";
import { navItemClass, useAfterMenuCloses } from "@/components/layout/section-nav";
import { useChatOpen } from "../chat-open";

/**
 * "Ask about me" at the end of the phone menu, where the header has no room for its button: plain text like the
 * menu's links, under the same name as the other ways into the chat (WCAG 3.2.4). The panel opens once the menu has
 * closed, so the menu's trigger has focus by then and closing the panel gives focus back to it.
 */
export function ChatMenuItem() {
  const { setOpen } = useChatOpen();
  const afterMenuCloses = useAfterMenuCloses();
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      className={cn(navItemClass, "cursor-pointer")}
      onClick={() => {
        afterMenuCloses(() => {
          setOpen(true);
        });
      }}
    >
      Ask about me
    </button>
  );
}
