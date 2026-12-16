import { z } from "zod";
import { isCountryCode, shortCountryName } from "./countries";

/**
 * A form's country rule (P3 spec 54), stored on `forms.geo_rule`; null
 * is "off". Safe in the browser, the proxy and the server.
 */

export const DEFAULT_BLOCKED_MESSAGE =
  "Sorry, this form isn't available in your country.";
/** `{countries}` fills itself in with the rule's countries. */
export const DEFAULT_PHONE_MESSAGE: Record<GeoMode, string> = {
  allow: "Please use a phone number from one of these countries: {countries}.",
  block: "Phone numbers from these countries can't be used here: {countries}.",
};
export const MAX_MESSAGE = 200;
export const MAX_COUNTRIES = 250;

export const NO_COUNTRIES = "Pick at least one country, or turn this off.";
export const UNKNOWN_COUNTRY = "That isn't a country code we know.";
export const COUNTRY_BLOCKED = "This form isn't available in your country.";

export type GeoMode = "allow" | "block";

const language = z.string().regex(/^[a-z]{2}$/);
const text = z
  .string()
  .trim()
  .min(1, "Write a message.")
  .max(MAX_MESSAGE, `Keep it to ${MAX_MESSAGE} characters.`)
  .refine((s) => !/[<>]/.test(s), "Plain text only, without < or >.");
const texts = z
  .record(language, text)
  .refine((m) => Object.keys(m).length >= 1 && Object.keys(m).length <= 12, {
    message: "Write a message.",
  });

export const GeoRule = z.object({
  mode: z.enum(["allow", "block"]),
  countries: z
    .array(z.string())
    .min(1, NO_COUNTRIES)
    .max(MAX_COUNTRIES)
    .refine((list) => list.every(isCountryCode), UNKNOWN_COUNTRY)
    .transform((list) => [...new Set(list)]),
  unknown: z.enum(["allow", "block"]),
  message: texts,
  show_country: z.boolean(),
  check_phone: z.boolean(),
  phone_message: texts.optional(),
});
export type GeoRule = z.infer<typeof GeoRule>;

export function defaultGeoRule(lang = "en"): GeoRule {
  return {
    mode: "allow",
    countries: [],
    unknown: "allow",
    message: { [lang]: DEFAULT_BLOCKED_MESSAGE },
    show_country: true,
    check_phone: false,
    phone_message: { [lang]: DEFAULT_PHONE_MESSAGE.allow },
  };
}

/** A stored rule, or null when it's off (or not one we can read). */
export function readGeoRule(value: unknown): GeoRule | null {
  if (!value || typeof value !== "object") return null;
  const parsed = GeoRule.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Whether a visitor from `country` (null: we can't tell) is kept out. */
export function isBlocked(rule: GeoRule, country: string | null): boolean {
  if (!country) return rule.unknown === "block";
  const listed = rule.countries.includes(country);
  return rule.mode === "allow" ? !listed : listed;
}

/** The text for a language: that language's, else the form's own
 * language's, else any. */
export function textFor(
  map: Record<string, string> | undefined,
  lang: string | null | undefined,
  defaultLang: string,
  fallback: string,
): string {
  if (!map) return fallback;
  return (
    (lang ? map[lang] : undefined) ??
    map[defaultLang] ??
    Object.values(map)[0] ??
    fallback
  );
}

/** "India, UAE, UK, US, Singapore". */
export function countryList(codes: string[]): string {
  return codes.map(shortCountryName).join(", ");
}

/** The phone message, with the rule's countries filled in. */
export function phoneMessage(rule: GeoRule, lang: string | null, defaultLang: string) {
  return textFor(
    rule.phone_message,
    lang,
    defaultLang,
    DEFAULT_PHONE_MESSAGE[rule.mode],
  ).replaceAll("{countries}", countryList(rule.countries));
}

/** Whether a phone number from `country` is refused ("Also check phone
 * numbers"). A number whose country can't be told is left to the
 * question's own checks. */
export function phoneRefused(rule: GeoRule, country: string | undefined): boolean {
  if (!rule.check_phone || !country) return false;
  const listed = rule.countries.includes(country);
  return rule.mode === "allow" ? !listed : listed;
}
