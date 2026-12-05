/**
 * A webhook's own headers (other screens §4), such as an API key the
 * receiving service wants. Stored where only the server reads them
 * (webhook_endpoints.custom_headers, migration 98); the screen shows
 * the names with the values masked.
 */
export type CustomHeader = { name: string; value: string };

export const MAX_CUSTOM_HEADERS = 10;
const MAX_VALUE = 1000;
const NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,64}$/;

/** Headers Haikuform sets or the HTTP stack owns: never the creator's. */
const RESERVED = new Set([
  "content-type",
  "content-length",
  "host",
  "connection",
  "transfer-encoding",
  "expect",
  "upgrade",
  "te",
  "trailer",
  "keep-alive",
  "proxy-authorization",
  "cookie",
]);

/** What's wrong with a header, in words for the form, or null. */
export function customHeaderProblem(h: CustomHeader): string | null {
  if (!NAME.test(h.name)) return `"${h.name}" isn't a valid header name.`;
  const lower = h.name.toLowerCase();
  if (
    RESERVED.has(lower) ||
    lower.startsWith("x-haikuform-") ||
    lower.startsWith("x-formcraft-")
  ) {
    return `${h.name} is set by Haikuform and can't be changed.`;
  }
  if (!h.value) return `Add a value for ${h.name}.`;
  if (h.value.length > MAX_VALUE) return `The value of ${h.name} is too long.`;
  if (/[\r\n\0]/.test(h.value)) return `The value of ${h.name} can't span lines.`;
  return null;
}

/** The stored list, tolerating anything unexpected in the column. */
export function customHeadersFrom(raw: unknown): CustomHeader[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (h): h is CustomHeader =>
        !!h &&
        typeof h === "object" &&
        typeof (h as CustomHeader).name === "string" &&
        typeof (h as CustomHeader).value === "string",
    )
    .filter((h) => customHeaderProblem(h) === null)
    .slice(0, MAX_CUSTOM_HEADERS);
}

/** "••••1234": enough to tell two values apart, not to use one. */
export function maskHeaderValue(value: string): string {
  return value.length > 8 ? `••••••${value.slice(-4)}` : "••••••";
}
