import { createHash, createHmac } from "node:crypto";
import { signingKey } from "@/lib/crypto/keys";

/**
 * Approval links (P3 spec 26): an approver's "Review and decide" link
 * and the respondent's status page. Each token is 32 bytes (an HMAC of
 * the row's id, so reminders can send the same link again), base64url;
 * only its SHA-256 is stored and looked up.
 */
function token(kind: "decision" | "status", id: string): string {
  return createHmac("sha256", signingKey("approval-link"))
    .update(`${kind}:${id}`)
    .digest("base64url");
}

export const decisionToken = (decisionId: string) => token("decision", decisionId);
export const statusToken = (responseId: string) => token("status", responseId);

export function hashToken(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** A token's shape, before any lookup. */
export function looksLikeToken(value: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(value);
}
