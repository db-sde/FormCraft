import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Webhook signatures, Stripe-style. Each delivery carries
 *
 *   X-Haikuform-Timestamp: 1793031457
 *   X-Haikuform-Signature: t=1793031457,v1=<hex HMAC-SHA256>
 *
 * where the HMAC is over `"<timestamp>.<raw body>"` with the endpoint's
 * own secret. Signing the timestamp too means a captured delivery can't
 * be replayed later: receivers reject a timestamp more than five minutes
 * old (verifySignature does). Signing is over the exact bytes sent, never
 * a re-serialisation.
 *
 * Every X-Haikuform-* header also goes out under its old name,
 * X-FormCraft-*, so receivers written before the rename (5 Dec 2026)
 * keep verifying. New receivers should read the Haikuform names.
 */

/** The same header under the pre-rename name, for old receivers. */
export function withLegacyNames(headers: Record<string, string>): Record<string, string> {
  const out = { ...headers };
  for (const [name, value] of Object.entries(headers)) {
    if (name.startsWith("X-Haikuform-")) {
      out[`X-FormCraft-${name.slice("X-Haikuform-".length)}`] = value;
    }
  }
  return out;
}

export const SIGNATURE_TOLERANCE_SECONDS = 300;

export function signPayload(
  secret: string,
  timestamp: number,
  rawPayload: string,
): string {
  return createHmac("sha256", secret)
    .update(`${timestamp}.${rawPayload}`, "utf8")
    .digest("hex");
}

export function signatureHeaderValue(
  secret: string,
  timestamp: number,
  rawPayload: string,
): string {
  return `t=${timestamp},v1=${signPayload(secret, timestamp, rawPayload)}`;
}

/** The headers a signed delivery carries, signed at the moment of sending. */
export function signatureHeaders(
  secret: string,
  rawPayload: string,
  now: Date = new Date(),
): Record<string, string> {
  const timestamp = Math.floor(now.getTime() / 1000);
  return withLegacyNames({
    "X-Haikuform-Timestamp": String(timestamp),
    "X-Haikuform-Signature": signatureHeaderValue(secret, timestamp, rawPayload),
  });
}

/** What a receiver does: the signature must match and be recent. Kept
 * here (constant-time) as the reference implementation for docs/tests. */
export function verifySignature(
  secret: string,
  rawPayload: string,
  headerValue: string,
  now: Date = new Date(),
  toleranceSeconds = SIGNATURE_TOLERANCE_SECONDS,
): boolean {
  const parts = Object.fromEntries(
    headerValue.split(",").map((part) => {
      const at = part.indexOf("=");
      return [part.slice(0, at).trim(), part.slice(at + 1).trim()];
    }),
  );
  const timestamp = Number(parts.t);
  if (!Number.isInteger(timestamp) || !parts.v1) return false;
  if (Math.abs(Math.floor(now.getTime() / 1000) - timestamp) > toleranceSeconds)
    return false;
  const expected = Buffer.from(signPayload(secret, timestamp, rawPayload));
  const actual = Buffer.from(parts.v1);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
