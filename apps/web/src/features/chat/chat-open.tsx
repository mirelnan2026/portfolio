"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { isChatShortcut } from "./chat-shortcut";

interface ChatOpen {
  open: boolean;
  setOpen: (open: boolean) => void;
}

const ChatOpenContext = createContext<ChatOpen | null>(null);

/**
 * Whether the chat panel is open, shared by every place that opens it: the header's button, the hero's, and ⌘K /
 * Ctrl+K anywhere on the page, which toggles it. The panel itself stays in the header; the others only change this.
 */
export function ChatOpenProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isChatShortcut(event)) {
        // The browser's own ⌘K / Ctrl+K (its search field) would take the keys otherwise.
        event.preventDefault();
        setOpen((current) => !current);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return <ChatOpenContext value={{ open, setOpen }}>{children}</ChatOpenContext>;
}

export function useChatOpen(): ChatOpen {
  const context = useContext(ChatOpenContext);
  if (context === null) {
    throw new Error(
      "useChatOpen needs a ChatOpenProvider above it (the root layout, behind CHAT_ENABLED)",
    );
  }
  return context;
}
