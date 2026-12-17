import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { signingKey } from "@/lib/crypto/keys";

/**
 * A recipient's keys (P3 spec 40). The personal link's token is 32
 * bytes derived from the recipient's id with the app's secret, so it can
 * be made again for a reminder but is never stored: the database keeps
 * only its SHA-256. Unsubscribe and open-pixel links carry the
 * recipient's id with a signature of their own; neither opens the form.
 */

const mac = (purpose: string, id: string, secret?: string) =>
  createHmac("sha256", signingKey("survey-link", secret))
    .update(`${purpose}:${id}`)
    .digest();

export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function inviteToken(recipientId: string, secret?: string): string {
  return mac("invite", recipientId, secret).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** `<recipient id>.<signature>` for unsubscribing or the open pixel. */
export function signedRecipient(
  purpose: "unsubscribe" | "open",
  recipientId: string,
  secret?: string,
): string {
  return `${recipientId}.${mac(purpose, recipientId, secret).subarray(0, 16).toString("base64url")}`;
}

export function readSignedRecipient(
  purpose: "unsubscribe" | "open",
  token: unknown,
  secret?: string,
): string | null {
  if (typeof token !== "string" || token.length > 80) return null;
  const [id, sig] = token.split(".");
  if (!id || !sig || !UUID.test(id)) return null;
  const want = mac(purpose, id, secret).subarray(0, 16);
  const given = Buffer.from(sig, "base64url");
  return given.length === want.length && timingSafeEqual(given, want) ? id : null;
}
