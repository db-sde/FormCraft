/**
 * Encrypted forms (P3 spec 38): what stands in for an encrypted answer
 * wherever the server passes answers on (Sheets, connectors, webhooks,
 * emails, exports). The answer itself is only ever ciphertext in the
 * response's envelope; this marker carries no part of it.
 */

export const ENCRYPTED_TEXT = "Encrypted";
export const ENCRYPTED_EMAIL_TEXT = "Encrypted answer. Open Haikuform to read it.";

export type EncryptedMarker = { readonly __encrypted: true };

export const ENCRYPTED_MARKER: EncryptedMarker = Object.freeze({ __encrypted: true });

export function isEncryptedMarker(value: unknown): value is EncryptedMarker {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { __encrypted?: unknown }).__encrypted === true
  );
}

/** Answers with the marker in place of each encrypted one. */
export function markEncrypted<T extends Record<string, unknown>>(
  answers: T,
  encryptedIds: readonly string[] | null | undefined,
): T {
  if (!encryptedIds || encryptedIds.length === 0) return answers;
  const out: Record<string, unknown> = { ...answers };
  for (const id of encryptedIds) out[id] = ENCRYPTED_MARKER;
  return out as T;
}
