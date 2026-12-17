import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The email provider's delivery events (OWNER-EMAILS.md §8). Resend
 * signs them the Svix way: `svix-id`, `svix-timestamp` and
 * `svix-signature` headers, an HMAC-SHA256 of "id.timestamp.body" with
 * the base64 secret after `whsec_`.
 */
export function verifyEmailEvent(
  body: string,
  headers: { id: string | null; timestamp: string | null; signature: string | null },
  secret: string,
  now = Date.now(),
): boolean {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature || !secret) return false;
  const sent = Number(timestamp) * 1000;
  // Five minutes either way: an old event replayed is refused.
  if (!Number.isFinite(sent) || Math.abs(now - sent) > 5 * 60_000) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  if (key.length === 0) return false;
  const expected = createHmac("sha256", key)
    .update(`${id}.${timestamp}.${body}`)
    .digest();
  return signature.split(" ").some((part) => {
    const [version, value] = part.split(",");
    if (version !== "v1" || !value) return false;
    const given = Buffer.from(value, "base64");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

/** `from` is the email's From header, for sending health per domain
 * (white-label phase B). */
export type EmailEvent =
  | {
      kind: "hard_bounce";
      messageId: string;
      to: string[];
      message: string | null;
      from?: string;
    }
  | { kind: "soft_bounce"; messageId: string; message: string | null; from?: string }
  | { kind: "complaint"; messageId: string; to: string[]; from?: string }
  | { kind: "delivered"; messageId: string; from?: string }
  /** Survey emails' open pixel, as the provider saw it (P3 spec 40). */
  | { kind: "opened"; messageId: string; from?: string }
  | { kind: "ignored" };

/** What one provider event means for the log. */
export function readEmailEvent(payload: unknown): EmailEvent {
  if (!payload || typeof payload !== "object") return { kind: "ignored" };
  const { type, data } = payload as { type?: unknown; data?: unknown };
  if (!data || typeof data !== "object") return { kind: "ignored" };
  const d = data as {
    email_id?: unknown;
    to?: unknown;
    from?: unknown;
    bounce?: { type?: unknown; message?: unknown };
  };
  const messageId = typeof d.email_id === "string" ? d.email_id : null;
  if (!messageId) return { kind: "ignored" };
  const from = typeof d.from === "string" ? { from: d.from.slice(0, 320) } : {};
  const to = (Array.isArray(d.to) ? d.to : [d.to])
    .filter((a): a is string => typeof a === "string")
    .map((a) => a.trim().toLowerCase())
    .filter(Boolean);
  switch (type) {
    case "email.bounced": {
      const message =
        typeof d.bounce?.message === "string" ? d.bounce.message.slice(0, 300) : null;
      // "Permanent" is a hard bounce; "Transient" (mailbox full, greylisted)
      // isn't a reason to stop sending.
      return d.bounce?.type === "Transient"
        ? { kind: "soft_bounce", messageId, message, ...from }
        : { kind: "hard_bounce", messageId, to, message, ...from };
    }
    case "email.complained":
      return { kind: "complaint", messageId, to, ...from };
    case "email.delivered":
      return { kind: "delivered", messageId, ...from };
    case "email.opened":
      return { kind: "opened", messageId, ...from };
    default:
      return { kind: "ignored" };
  }
}
