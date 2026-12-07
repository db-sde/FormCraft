/**
 * The rules of the owner-email queue (OWNER-EMAILS.md §3–4), kept pure
 * so they can be tested on their own.
 */

/** Minutes to wait before each retry: about 1, 5 and 30 (§3). */
export const RETRY_DELAYS_MIN = [1, 5, 30] as const;
/** The first try plus three retries. */
export const MAX_ATTEMPTS = RETRY_DELAYS_MIN.length + 1;
/** Emails sent per run of the once-a-minute job. */
export const OWNER_EMAIL_BATCH = 50;

/** One email per response and recipient: the same pair is never queued
 * (or sent) twice. */
export function ownerEmailKey(responseId: string, recipient: string): string {
  return `${responseId}:${recipient.trim().toLowerCase()}`;
}

/** What happens after a failed attempt (`attempts` counts it). */
export function failureOutcome(
  attempts: number,
  now: number,
): { status: "retrying"; nextAttemptAt: string } | { status: "failed" } {
  if (attempts >= MAX_ATTEMPTS) return { status: "failed" };
  const delay = RETRY_DELAYS_MIN[Math.max(0, attempts - 1)] ?? RETRY_DELAYS_MIN.at(-1)!;
  return {
    status: "retrying",
    nextAttemptAt: new Date(now + delay * 60_000).toISOString(),
  };
}

export function suppressedMessage(address: string): string {
  return `We couldn't deliver to ${address}. Check it in Integrations > Email.`;
}

export type OwnerEmailState = "sending" | "not_sending" | "off" | "waiting";

/**
 * The form's status line (§5): "Sending" once one went and nothing has
 * failed since, "Not sending" with the reason while the latest attempt
 * failed, "Off" when the creator turned it off. A form with no attempt
 * yet is waiting for its first response.
 */
export function ownerEmailState(input: {
  enabled: boolean;
  consecutiveFailures: number;
  lastSuccessAt: string | null;
}): OwnerEmailState {
  if (!input.enabled) return "off";
  if (input.consecutiveFailures > 0) return "not_sending";
  return input.lastSuccessAt ? "sending" : "waiting";
}

/** The response timeline's line for one email (§5): never "Skipped"
 * without a reason. */
export function timelineLine(row: {
  status: string;
  recipient: string;
  last_error: string | null;
}): { title: string; outcome: "ok" | "failed" | "skipped"; detail?: string } {
  const to = `Email to ${row.recipient}`;
  switch (row.status) {
    case "sent":
      return { title: `${to}: Sent`, outcome: "ok" };
    case "queued":
    case "sending":
      return { title: `${to}: Sending`, outcome: "ok" };
    case "retrying":
      return {
        title: `${to}: Retrying`,
        outcome: "failed",
        detail: row.last_error ?? undefined,
      };
    case "deferred":
      return {
        title: `${to}: In the daily summary`,
        outcome: "skipped",
        detail: row.last_error ?? undefined,
      };
    case "bounced":
      return {
        title: `${to}: Bounced`,
        outcome: "failed",
        detail: row.last_error ?? undefined,
      };
    default:
      return {
        title: `${to}: Failed`,
        outcome: "failed",
        detail: row.last_error ?? "The email service refused it.",
      };
  }
}
