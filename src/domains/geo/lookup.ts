import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/max";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { QuestionV1 } from "@/domains/forms/schema";
import { phoneMessage, phoneRefused, readGeoRule, type GeoRule } from "./rule";

/**
 * A form's country rule (P3 spec 54) for the server's checks, and the
 * phone-number check at submit. Plain server code (no request), so the
 * submit checks can use it anywhere.
 */

type Admin = SupabaseClient<Database>;

export type Lookup = {
  formId: string;
  workspaceId: string;
  isTest: boolean;
  rule: GeoRule | null;
  /** The form's own language. */
  language: string;
  /** The response's language, when asked by response. */
  responseLanguage: string | null;
};

const cache = new Map<string, { value: Lookup | null; until: number }>();

/** The form's rule (null: none, or its plan doesn't allow one), cached
 * for 10 seconds: every save asks, and a changed rule applies within
 * seconds on every server. */
export async function countryRuleFor(
  admin: Admin,
  ref: { formId: string } | { responseId: string },
): Promise<Lookup | null> {
  const key = "formId" in ref ? `f:${ref.formId}` : `r:${ref.responseId}`;
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  const { data, error } = await admin.rpc("country_rule_for", {
    p_form_id: "formId" in ref ? ref.formId : undefined,
    p_response_id: "responseId" in ref ? ref.responseId : undefined,
  });
  if (error) throw error;
  const row = data as {
    form_id: string;
    workspace_id: string;
    is_test: boolean;
    response_language: string | null;
    rule: unknown;
    language: string;
  } | null;
  const value: Lookup | null = row
    ? {
        formId: row.form_id,
        workspaceId: row.workspace_id,
        isTest: row.is_test,
        rule: readGeoRule(row.rule),
        language: row.language,
        responseLanguage: row.response_language,
      }
    : null;
  if (cache.size > 5000) cache.clear();
  cache.set(key, { value, until: Date.now() + 10_000 });
  return value;
}

/** Forgets a form's cached rule on this server (after it's saved). */
export function forgetCountryRule(formId: string): void {
  cache.delete(`f:${formId}`);
}

type PhoneCountryError = {
  questionId: string;
  message: string;
  reason: "country";
  field?: "phone";
};

/**
 * "Also check phone numbers": each phone answer's country, from its
 * country code (or the question's default country), against the list.
 */
export async function phoneCountryErrors(
  admin: Admin,
  responseId: string,
  questions: QuestionV1[],
  answers: Record<string, unknown>,
): Promise<PhoneCountryError[]> {
  // Phone questions, and the phone in a contact-info question (round-two
  // retest: it went through whatever its country).
  const phones = questions.flatMap((q) => {
    const value = answers[q.id];
    const number =
      q.type === "phone"
        ? value
        : q.type === "contact_info" && value && typeof value === "object"
          ? (value as Record<string, unknown>).phone
          : undefined;
    return typeof number === "string" && number.trim() !== ""
      ? [{ q, number: number.trim() }]
      : [];
  });
  if (phones.length === 0) return [];
  const found = await countryRuleFor(admin, { responseId });
  const rule = found?.rule;
  // A test is checked like a live response (HF-108).
  if (!found || !rule?.check_phone) return [];
  const errors: PhoneCountryError[] = [];
  for (const { q, number } of phones) {
    const fallback = (q.settings as { defaultCountry?: string }).defaultCountry;
    const parsed = parsePhoneNumberFromString(
      number,
      fallback?.toUpperCase() as CountryCode | undefined,
    );
    if (phoneRefused(rule, parsed?.country)) {
      errors.push({
        questionId: q.id,
        message: phoneMessage(rule, found.responseLanguage, found.language),
        reason: "country",
        // Back to the phone, not to the name (round-three retest).
        ...(q.type === "contact_info" ? { field: "phone" as const } : {}),
      });
    }
  }
  return errors;
}
