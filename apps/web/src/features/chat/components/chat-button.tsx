"use client";

import { Button } from "@/components/ui/button";
import { useChatOpen } from "../chat-open";

/**
 * The hero's way into the chat, after the contact links as the design canvas has it: it opens the panel that lives in
 * the header. Same name as the header's button, since both do the same thing (WCAG 3.2.4, consistent
 * identification). Teal on its soft tint, like the availability badge, a pair the contrast test checks. Closing the
 * panel gives focus back here: the dialog returns it to the element focused before it opened.
 */
export function ChatButton() {
  const { setOpen } = useChatOpen();
  return (
    <Button
      type="button"
      size="lg"
      aria-haspopup="dialog"
      // Button merges its classes with cn, so these replace the default variant's background and hover.
      className="bg-brand-soft text-brand underline-offset-4 hover:bg-brand-soft hover:underline"
      onClick={() => {
        setOpen(true);
      }}
    >
      Ask about me
    </Button>
  );
}
