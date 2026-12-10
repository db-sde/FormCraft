/**
 * Errors worth one more try: the database was busy, a lock or statement
 * timed out, or the connection dropped. Supabase errors are plain
 * objects with a Postgres or PostgREST `code`; a dropped connection
 * reaches us as a TypeError ("fetch failed").
 */
const TRANSIENT_CODES = new Set([
  "40001", // serialization_failure
  "40P01", // deadlock_detected
  "55P03", // lock_not_available
  "57014", // query_canceled (statement timeout)
  "57P01", // admin_shutdown
  "53300", // too_many_connections
  "PGRST000", // PostgREST couldn't reach the database
  "PGRST001",
  "PGRST002",
  "PGRST003", // timed out waiting for a pooled connection
]);

export function isTransientDbError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { code, message, name } = error as {
    code?: unknown;
    message?: unknown;
    name?: unknown;
  };
  if (typeof code === "string") {
    if (TRANSIENT_CODES.has(code) || code.startsWith("08")) return true;
  }
  const text = typeof message === "string" ? message.toLowerCase() : "";
  if (name === "TypeError" && text.includes("fetch failed")) return true;
  if (name === "AbortError") return true;
  return /fetch failed|socket hang up|econnreset|etimedout|timed out|timeout|upstream|bad gateway|service unavailable/.test(
    text,
  );
}

/**
 * Runs `task`, trying again after a short wait when it fails with a
 * transient error. Other errors, and the last transient one, are thrown
 * as they are.
 */
export async function withTransientRetry<T>(
  task: () => Promise<T>,
  { attempts = 3, delayMs = 600 }: { attempts?: number; delayMs?: number } = {},
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await task();
    } catch (error) {
      if (attempt >= attempts || !isTransientDbError(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, delayMs * attempt));
    }
  }
}
