/**
 * The lines the chat shows a visitor that both sides need: the route sends them, the browser recognises them.
 * No server-only code here, so the client component can import it.
 */
export const chatErrors = {
  conversationEnded: "This conversation can no longer continue. Start a new one.",
  unavailable: "The chat is unavailable right now. Try again later.",
  conversationFull: "This conversation has reached its limit. Start a new one to ask more.",
  // One line per rate limit, so a visitor knows whether to wait a minute or come back another day (preview pass,
  // 2026-12-01). No numbers and no exact time: the daily window's reset is only an estimate.
  tooFast: "You've asked several questions in a row. Try again in a minute.",
  dailyLimit: "You've reached today's limit of questions. Try again tomorrow.",
  // Every visitor together reached the day's limit (ADR 0022): not this visitor's doing, so it says so.
  globalLimit: "The chat has reached its limit for today. Try again tomorrow.",
} as const;
