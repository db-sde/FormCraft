/**
 * Bounded exponential backoff for background jobs (Sheets rows and app
 * connectors). Index is the attempt number that just failed (0 = the
 * first attempt); value is how long to wait before the next one. After
 * exhausting the array the job is marked 'exhausted' rather than
 * retried forever — "bounded" per the spec, not infinite.
 */
const BACKOFF_SCHEDULE_MS = [
  60_000, // 1 min after attempt 1
  5 * 60_000, // 5 min after attempt 2
  30 * 60_000, // 30 min after attempt 3
  2 * 60 * 60_000, // 2 hr after attempt 4
  6 * 60 * 60_000, // 6 hr after attempt 5 (P2 spec 1)
  12 * 60 * 60_000, // 12 hr after attempt 6
];

export const MAX_DELIVERY_ATTEMPTS = BACKOFF_SCHEDULE_MS.length + 1;

/** Given the attempt count that just failed (1-based — the count
 * *after* incrementing for this attempt), returns the delay in ms
 * before the next attempt, or null if attempts are exhausted. */
export function nextBackoffDelayMs(failedAttemptCount: number): number | null {
  const index = failedAttemptCount - 1;
  if (index < 0 || index >= BACKOFF_SCHEDULE_MS.length) return null;
  return BACKOFF_SCHEDULE_MS[index];
}

export function isExhausted(failedAttemptCount: number): boolean {
  return nextBackoffDelayMs(failedAttemptCount) === null;
}

/**
 * Webhook deliveries have their own, shorter rules (other screens §4):
 * a timeout, a network error, a 5xx or a 429 is tried again after 1, 5
 * and 30 minutes; any other answer (a 4xx, a redirect) isn't, since
 * sending the same thing again won't change it.
 */
const WEBHOOK_RETRY_MS = [60_000, 5 * 60_000, 30 * 60_000];

export const MAX_WEBHOOK_ATTEMPTS = WEBHOOK_RETRY_MS.length + 1;

/** After this many failed attempts in a row the endpoint is paused and
 * its owner emailed (record_webhook_attempt, migration 98). */
export const PAUSE_AFTER_FAILURES = 20;

/** The rules in one paragraph, as the deliveries screen shows them. */
export const RETRY_RULES =
  "If your endpoint times out, can't be reached, or answers 5xx or 429, Haikuform tries again after 1, 5 and 30 minutes. Other answers, like 400 or 404, aren't retried. After 20 failed attempts in a row the webhook is paused and the form's owner gets an email. Deliveries are kept for 15 days.";

/** The wait before a webhook's next attempt, or null when it shouldn't
 * be tried again (out of attempts, or an answer retrying won't fix). */
export function nextWebhookRetryMs(
  failedAttemptCount: number,
  retryable: boolean,
): number | null {
  if (!retryable) return null;
  return WEBHOOK_RETRY_MS[failedAttemptCount - 1] ?? null;
}

/** Whether an answer is worth trying again: no answer at all (timeout,
 * network), a server error, or "too many requests". */
export function isRetryableStatus(statusCode: number | null | undefined): boolean {
  if (statusCode == null) return true;
  return statusCode >= 500 || statusCode === 429;
}
