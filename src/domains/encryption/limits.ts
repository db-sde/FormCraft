/** Encrypted forms (P3 spec 38): the numbers, safe for any bundle. */

export const RELOCK_CHOICES = [5, 15, 30, 60] as const;
export const DEFAULT_RELOCK_MINUTES = 30;
export const PASSPHRASE_MIN = 12;
export const PASSPHRASE_MAX = 200;
/** Recovery-file restores per member per hour; key resets per day. */
export const RESTORES_PER_HOUR = 5;
export const RESETS_PER_DAY = 3;
/** Responses per decrypted export. */
export const EXPORT_LIMIT = 10_000;
/** Biggest file encrypted in the browser. */
export const ENCRYPTED_FILE_MAX_BYTES = 25 * 1024 * 1024;
/** The previous key still takes submissions this long after a rotation
 * (a page loaded before it). */
export const ROTATION_GRACE_MS = 10 * 60 * 1000;
/** Biggest envelope a submit may carry (files travel separately). */
export const ENVELOPE_MAX_CHARS = 900_000;
