import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { normaliseEmail } from "./settings";

/**
 * Codes and session tokens for the respondent portal (P3 spec 31).
 * Only hashes are stored; the code and the cookie value are never
 * logged.
 */

export const PORTAL_COOKIE = "hf_portal";
export const CODE_MINUTES = 10;
export const CODE_TRIES = 5;
export const RESEND_SECONDS = 60;
/** "Shared computers": a session ends after this long without a visit. */
export const SHARED_IDLE_MS = 24 * 3_600_000;

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

export const emailHash = (email: string) => sha256(normaliseEmail(email));

/** A 6-digit code, with its salt and the hash the database keeps. */
export function newCode(): { code: string; salt: string; hash: string } {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const salt = randomBytes(16).toString("hex");
  return { code, salt, hash: sha256(salt + code) };
}

/** A cookie value (256 bits) and the hash the session row keeps. */
export function newSessionToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: sha256(token) };
}

/** Compares two hex hashes in constant time. */
export function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

/** A code typed with spaces or a dash still counts: "123 456". */
export function cleanCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const digits = value.replace(/[\s-]/g, "");
  return /^\d{6}$/.test(digits) ? digits : null;
}
