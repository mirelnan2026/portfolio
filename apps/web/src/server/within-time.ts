/**
 * Waits for `load`, but no longer than `ms`: past it, the promise rejects with an error naming `what`. For reads that
 * have no timeout of their own (the database has no query timeout), so a slow one cannot hold a response. The timer
 * is cleared either way; the slow read itself is not cancelled, only no longer waited for.
 */
export async function withinTime<T>(load: () => Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${what} took longer than ${String(ms)} ms`));
    }, ms);
  });
  try {
    return await Promise.race([load(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
