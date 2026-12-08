import { createHash } from "node:crypto";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";

/**
 * Customer details for Meta's matching (Formflow features, stage 3):
 * picked from the answers, normalised the way Meta asks, then hashed
 * (SHA-256, lowercase hex). Only the hashes ever leave or get stored.
 */

export const MATCH_FIELDS = ["em", "ph", "fn", "ln", "ct", "zp"] as const;
export type MatchField = (typeof MATCH_FIELDS)[number];
export type MatchFields = Record<MatchField, boolean>;

export const DEFAULT_MATCH_FIELDS: MatchFields = {
  em: true,
  ph: true,
  fn: false,
  ln: false,
  ct: false,
  zp: false,
};

export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** Trimmed and lowercased; empty when it isn't an email. */
export function normaliseEmail(raw: string): string {
  const email = raw.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
}

/**
 * Digits only, with the country code: "+91 98123 45678" and
 * "098123 45678" (default 91) both give 919812345678. A number typed
 * with + keeps its own code; one of 10 digits or fewer, after dropping
 * leading zeros, gets the default.
 */
export function normalisePhone(raw: string, defaultCountryCode: string): string {
  const international = raw.trim().startsWith("+");
  const digits = raw.replace(/\D/g, "").replace(/^0+/, "");
  if (digits.length < 6) return "";
  const full =
    international || digits.length > 10 ? digits : `${defaultCountryCode}${digits}`;
  return full.length <= 15 ? full : "";
}

/** Lowercase letters only ("Anne-Marie" → "annemarie"), any script
 * (with its vowel signs: "प्रिया" stays whole). */
export function normaliseName(raw: string): string {
  return raw
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}]/gu, "");
}

/** Lowercase, no spaces or punctuation ("New Delhi" → "newdelhi"). */
export function normaliseCity(raw: string): string {
  return normaliseName(raw);
}

/** As typed, lowercased, no spaces ("SW1A 1AA" → "sw1a1aa"). */
export function normalisePostcode(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, "");
}

export type CustomerDetails = Partial<Record<MatchField, string>>;

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/**
 * The respondent's details, raw, from the questions made for them: the
 * first email and phone questions (or a contact block's), the name from a
 * contact block, city and postcode from an address question. Never from
 * free-text answers.
 */
export function customerDetails(
  schema: Pick<FormSchemaV1, "questions">,
  answers: Record<string, unknown>,
): CustomerDetails {
  const out: CustomerDetails = {};
  const questions = [...schema.questions].sort((a, b) => a.order - b.order);
  for (const q of questions) {
    const value = answers[q.id];
    if (value === undefined || value === null) continue;
    if (q.type === "email" && !out.em && text(value)) out.em = text(value);
    else if (q.type === "phone" && !out.ph && text(value)) out.ph = text(value);
    else if (q.type === "contact_info" && typeof value === "object") {
      const c = value as Record<string, unknown>;
      if (!out.em && text(c.email)) out.em = text(c.email);
      if (!out.ph && text(c.phone)) out.ph = text(c.phone);
      const name = text(c.name).split(/\s+/).filter(Boolean);
      if (!out.fn && name.length > 0) out.fn = name[0];
      if (!out.ln && name.length > 1) out.ln = name[name.length - 1];
    } else if (q.type === "address" && typeof value === "object") {
      const a = value as Record<string, unknown>;
      if (!out.ct && text(a.city)) out.ct = text(a.city);
      if (!out.zp && text(a.postalCode)) out.zp = text(a.postalCode);
    }
  }
  return out;
}

/**
 * Meta's user_data fields from the details the owner chose to send:
 * normalised, hashed, each as a one-item array. Empty after
 * normalising means not sent.
 */
export function hashedUserData(
  details: CustomerDetails,
  fields: MatchFields,
  defaultCountryCode: string,
): Partial<Record<MatchField, string[]>> {
  const normalise: Record<MatchField, (raw: string) => string> = {
    em: normaliseEmail,
    ph: (raw) => normalisePhone(raw, defaultCountryCode),
    fn: normaliseName,
    ln: normaliseName,
    ct: normaliseCity,
    zp: normalisePostcode,
  };
  const out: Partial<Record<MatchField, string[]>> = {};
  for (const field of MATCH_FIELDS) {
    const raw = details[field];
    if (!fields[field] || !raw) continue;
    const value = normalise[field](raw);
    if (value) out[field] = [sha256(value)];
  }
  return out;
}
