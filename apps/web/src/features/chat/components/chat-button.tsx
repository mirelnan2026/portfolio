"use client";

import { MessageCircleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useChatOpen } from "../chat-open";

/**
 * The hero's way into the chat: it opens the panel that lives in the header. Its name differs from the header's
 * button ("Ask about me"), so both can be told apart; closing the panel gives focus back here (the dialog returns
 * it to the element focused before it opened).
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
      Ask about my work
    </Button>
  );
}
