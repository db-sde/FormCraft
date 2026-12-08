import { sha256 } from "./matching";

/**
 * Who sees the Meta consent line (Formflow features, stage 3). "Ask
 * everyone" is the default; "regulated" is the EU and EEA, the UK and
 * California, from Vercel's country and region headers; "don't ask" is
 * for owners who collect consent on their own site.
 */

export const CONSENT_MODES = ["ask_everyone", "ask_regulated", "dont_ask"] as const;
export type ConsentMode = (typeof CONSENT_MODES)[number];

/** EU members, the rest of the EEA, and the UK (ISO 3166-1 alpha-2). */
const REGULATED_COUNTRIES = new Set([
  "AT",
  "BE",
  "BG",
  "HR",
  "CY",
  "CZ",
  "DK",
  "EE",
  "FI",
  "FR",
  "DE",
  "GR",
  "HU",
  "IE",
  "IT",
  "LV",
  "LT",
  "LU",
  "MT",
  "NL",
  "PL",
  "PT",
  "RO",
  "SK",
  "SI",
  "ES",
  "SE",
  "IS",
  "LI",
  "NO",
  "GB",
]);

export type VisitorPlace = { country?: string | null; region?: string | null };

export function isRegulated({ country, region }: VisitorPlace): boolean {
  const c = (country ?? "").toUpperCase();
  if (REGULATED_COUNTRIES.has(c)) return true;
  return c === "US" && (region ?? "").toUpperCase() === "CA";
}

/** Where the visitor is, from the hosting provider's headers. */
export function visitorPlace(headers: Headers): VisitorPlace {
  return {
    country: headers.get("x-vercel-ip-country"),
    region: headers.get("x-vercel-ip-country-region"),
  };
}

/** Whether this visitor is asked before anything goes to Meta. */
export function consentAsked(mode: ConsentMode, place: VisitorPlace): boolean {
  if (mode === "dont_ask") return false;
  if (mode === "ask_regulated") return isRegulated(place);
  return true;
}

/** The wording agreed to, kept with the response as its hash. */
export function consentTextHash(text: string): string {
  return sha256(text.trim());
}
