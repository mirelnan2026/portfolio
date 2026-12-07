/** Seconds with one decimal, rounded down ("1.2s"): how long a request has been waiting (the chat, job match). */
export function formatElapsed(ms: number): string {
  const tenths = Math.max(0, Math.floor(ms / 100));
  return `${(tenths / 10).toFixed(1)}s`;
}
