import "server-only";
import { createHash } from "node:crypto";

/** Staff passwords: longer than a customer's (they open every account). */
export const STAFF_PASSWORD_MIN = 12;

/** An invite link's secret: 32 random bytes, base64url. */
export const INVITE_TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** What the database keeps of a link's secret. */
export function inviteHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
