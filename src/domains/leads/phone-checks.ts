import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/max";
import type { PhoneBlockReason, PhoneChecks } from "./checks";

/**
 * Phone checks (P2 spec 5), the same in the browser and on the server:
 * a real number for its country (libphonenumber with full metadata),
 * only allowed countries, mobiles only (Pro), and no test numbers like
 * 9999999999. The browser loads this on demand: the metadata is large.
 */

export type PhoneCheckOutcome =
  { ok: true; e164?: string } | { ok: false; reason: PhoneBlockReason; message: string };

/** "Indian", "UK" … for the countries people use most; others by name. */
const ADJECTIVES: Record<string, string> = {
  IN: "Indian",
  US: "US",
  GB: "UK",
  AE: "UAE",
  AU: "Australian",
  CA: "Canadian",
  SG: "Singapore",
  NZ: "New Zealand",
  DE: "German",
  FR: "French",
  IE: "Irish",
  SA: "Saudi",
  NP: "Nepali",
  BD: "Bangladeshi",
  LK: "Sri Lankan",
  PK: "Pakistani",
};

export function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

function numberFor(country: string | undefined, mobile: boolean): string {
  const kind = mobile ? "mobile number" : "number";
  if (!country) return `phone ${kind}`;
  const adjective = ADJECTIVES[country];
  return adjective ? `${adjective} ${kind}` : `${kind} for ${countryName(country)}`;
}

/** 9999999999, 0000000000, 1234567890, 9876543210 … */
export function looksFake(digits: string): boolean {
  if (digits.length < 6) return false;
  if (/^(\d)\1+$/.test(digits)) return true;
  const up = "01234567890123456789";
  const down = "98765432109876543210";
  return up.includes(digits) || down.includes(digits);
}

export function checkPhone(
  value: string,
  defaultCountry: string | undefined,
  checks: PhoneChecks | null,
  options: { pro: boolean },
): PhoneCheckOutcome {
  if (!checks) return { ok: true };
  const typed = value.trim();
  if (!typed) return { ok: true };
  const country = defaultCountry?.toUpperCase() as CountryCode | undefined;
  const parsed = parsePhoneNumberFromString(typed, country);
  const mobileOnly = checks.mobileOnly && options.pro;
  const where = parsed?.country ?? country;

  if (checks.blockFake) {
    const national = parsed?.nationalNumber ?? typed.replace(/\D/g, "");
    if (looksFake(national) || looksFake(typed.replace(/\D/g, "").slice(-10))) {
      return {
        ok: false,
        reason: "fake",
        message: `This doesn't look like a real ${numberFor(where, mobileOnly)}.`,
      };
    }
  }
  if (checks.valid || mobileOnly || checks.allowedCountries.length > 0) {
    if (!parsed || !parsed.isValid()) {
      return {
        ok: false,
        reason: "invalid",
        message: where
          ? `This doesn't look like a valid ${numberFor(where, mobileOnly)}.`
          : "Enter a valid phone number, with its country code (like +44).",
      };
    }
  }
  if (parsed && checks.allowedCountries.length > 0) {
    if (!parsed.country || !checks.allowedCountries.includes(parsed.country)) {
      const names = checks.allowedCountries.map(countryName);
      return {
        ok: false,
        reason: "country",
        message:
          names.length === 1
            ? `Please enter a number from ${names[0]}.`
            : `Please enter a number from one of: ${names.join(", ")}.`,
      };
    }
  }
  if (parsed && mobileOnly) {
    const type = parsed.getType();
    if (type !== "MOBILE" && type !== "FIXED_LINE_OR_MOBILE") {
      return {
        ok: false,
        reason: "landline",
        message:
          type === "FIXED_LINE"
            ? "This looks like a landline. Please enter a mobile number."
            : "Please enter a mobile number.",
      };
    }
  }
  return parsed?.isValid() ? { ok: true, e164: parsed.format("E.164") } : { ok: true };
}

/** A stored number for people to read: "+91 98220 12345". Numbers that
 * don't parse (older answers, free text) show as typed. Server-side:
 * the metadata stays out of the respondent's bundle. */
export function displayPhone(value: string): string {
  if (!value.startsWith("+")) return value;
  const parsed = parsePhoneNumberFromString(value);
  return parsed?.isValid() ? parsed.formatInternational() : value;
}
