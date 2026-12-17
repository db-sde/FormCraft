import { createHash, createHmac, randomInt } from "node:crypto";
import { signingKey } from "@/lib/crypto/keys";

/**
 * Signing links (P3 spec 28). Each signer's token is 32 bytes (an HMAC
 * of the signer's id and link version, so reminders can send the same
 * link again), base64url; only its SHA-256 is stored and looked up.
 * Changing a signer's email bumps the version: the old link stops.
 */
export function signerToken(signerId: string, version: number): string {
  return createHmac("sha256", signingKey("signing-link"))
    .update(`signer:${signerId}:${version}`)
    .digest("base64url");
}

export function hashToken(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** A token's shape, before any lookup. */
export function looksLikeToken(value: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(value);
}

/** A 6-digit email code, and its hash (tied to the signer). */
export function newCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}
export function hashCode(signerId: string, code: string): string {
  return createHmac("sha256", signingKey("signing-link"))
    .update(`code:${signerId}:${code}`)
    .digest("hex");
}
