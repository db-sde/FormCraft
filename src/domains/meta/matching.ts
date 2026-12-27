import { createHash } from "node:crypto";
import { readableTitle } from "@/domains/logic/recall-pattern";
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
 * Which questions the email, phone and name come from (QA NF26-04). Set
 * by the owner on the Setup tab; a role left unset, or pointing at a
 * question that's gone, falls back to the first question that fits.
 */
export type QuestionMap = { em?: string; ph?: string; name?: string };
export type MapRole = keyof QuestionMap;

export function readQuestionMap(raw: unknown): QuestionMap {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: QuestionMap = {};
  for (const role of ["em", "ph", "name"] as const) {
    const id = o[role];
    if (typeof id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(id)) out[role] = id;
  }
  return out;
}

type Question = FormSchemaV1["questions"][number];

const contactHas = (q: Question, field: "name" | "email" | "phone") =>
  q.type === "contact_info" &&
  ((q.settings as { fields?: string[] }).fields ?? ["name", "email", "phone"]).includes(
    field,
  );

/** The questions that can give each detail, in form order. A name can
 * also come from a short-text question, but only when the owner picks
 * it: it's never guessed from free text. */
export function matchCandidates(
  schema: Pick<FormSchemaV1, "questions">,
): Record<MapRole, { id: string; label: string }[]> {
  const questions = [...schema.questions].sort((a, b) => a.order - b.order);
  const pick = (test: (q: Question) => boolean) =>
    questions.filter(test).map((q) => ({
      id: q.id,
      label: readableTitle(q.label, questions, "Untitled question"),
    }));
  return {
    em: pick((q) => q.type === "email" || contactHas(q, "email")),
    ph: pick((q) => q.type === "phone" || contactHas(q, "phone")),
    name: pick((q) => contactHas(q, "name") || q.type === "short_text"),
  };
}

/** What a picked question gives for a role, raw. */
function detailFrom(q: Question, value: unknown, role: MapRole): string {
  if (q.type === "contact_info") {
    if (!value || typeof value !== "object") return "";
    const c = value as Record<string, unknown>;
    return text(role === "em" ? c.email : role === "ph" ? c.phone : c.name);
  }
  return text(value);
}

/**
 * The respondent's details, raw, from the questions made for them: the
 * ones the owner mapped, else the first email and phone questions (or a
 * contact block's), the name from a contact block, city and postcode
 * from an address question. Never from free-text answers the owner
 * didn't pick.
 */
export function customerDetails(
  schema: Pick<FormSchemaV1, "questions">,
  answers: Record<string, unknown>,
  map: QuestionMap = {},
): CustomerDetails {
  const out: CustomerDetails = {};
  const questions = [...schema.questions].sort((a, b) => a.order - b.order);
  const byId = new Map(questions.map((q) => [q.id, q]));
  const candidates = matchCandidates(schema);
  const mapped = (role: MapRole): Question | undefined => {
    const id = map[role];
    return id && candidates[role].some((c) => c.id === id) ? byId.get(id) : undefined;
  };
  const setName = (full: string) => {
    const name = full.split(/\s+/).filter(Boolean);
    if (name.length > 0) out.fn = name[0];
    if (name.length > 1) out.ln = name[name.length - 1];
  };
  // A mapped question is the only source for its detail.
  const em = mapped("em");
  if (em) out.em = detailFrom(em, answers[em.id], "em") || undefined;
  const ph = mapped("ph");
  if (ph) out.ph = detailFrom(ph, answers[ph.id], "ph") || undefined;
  const nameQuestion = mapped("name");
  if (nameQuestion) setName(detailFrom(nameQuestion, answers[nameQuestion.id], "name"));
  for (const q of questions) {
    const value = answers[q.id];
    if (value === undefined || value === null) continue;
    if (q.type === "email" && !em && !out.em && text(value)) out.em = text(value);
    else if (q.type === "phone" && !ph && !out.ph && text(value)) out.ph = text(value);
    else if (q.type === "contact_info" && typeof value === "object") {
      const c = value as Record<string, unknown>;
      if (!em && !out.em && text(c.email)) out.em = text(c.email);
      if (!ph && !out.ph && text(c.phone)) out.ph = text(c.phone);
      if (!nameQuestion && !out.fn && text(c.name)) setName(text(c.name));
    } else if (q.type === "address" && typeof value === "object") {
      const a = value as Record<string, unknown>;
      if (!out.ct && text(a.city)) out.ct = text(a.city);
      if (!out.zp && text(a.postalCode)) out.zp = text(a.postalCode);
    }
  }
  for (const key of Object.keys(out) as MatchField[]) {
    if (!out[key]) delete out[key];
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
