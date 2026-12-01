"use client";

import { MessageCircleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useChatOpen } from "../chat-open";

/**
 * The hero's way into the chat, the second action after the CV (variant F of the design canvas): it opens the panel
 * that lives in the header. Same name and icon as the header's button and the floating one, since all three do the
 * same thing (WCAG 3.2.4, consistent identification). Outline, not teal: the accent marks information only. Closing
 * the panel gives focus back here: the dialog returns it to the element focused before it opened.
 */
export function ChatButton() {
  const { setOpen } = useChatOpen();
  return (
    <Button
      type="button"
      variant="outline"
      size="lg"
      aria-haspopup="dialog"
      onClick={() => {
        setOpen(true);
      }}
    >
      <MessageCircleIcon aria-hidden="true" />
      Ask about me
    </Button>
  );
}
