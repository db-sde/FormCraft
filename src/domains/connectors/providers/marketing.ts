import type { ResponseContext } from "@/domains/responses/context";
import { isTicked } from "@/domains/forms/toggles";
import type { FieldInfo } from "../catalog";
import { asList } from "../links";
import { resolveSource, type MappingValue } from "../mapping";

/**
 * What the four email-marketing apps share (P2 spec 2): Mailchimp,
 * Brevo, ActiveCampaign and MailerLite.
 *
 * - **Consent.** With a consent question, only people who ticked it are
 *   subscribed; the rest are logged as skipped "No marketing consent".
 *   The response itself is never affected.
 * - **Tags.** Fixed tags plus each option chosen in one question, cut
 *   (not refused) to what the app allows.
 * - **Names.** "Full name" can be split at the first space into the
 *   app's first and last name fields.
 * - **Phones** go out in E.164 (+919822012345) or not at all.
 */

type MarketingSettings = {
  consentQuestionId?: string;
  tags: string[];
  tagQuestionId?: string;
  /** Outcome quizzes (P3 spec 56): tag with the outcome's key. */
  tagWithOutcome?: boolean;
};

/** Whether this response may be subscribed: no consent question set, or
 * the respondent ticked it on the path they took. */
export function hasConsent(
  response: Pick<ResponseContext, "answers" | "path">,
  settings: Pick<MarketingSettings, "consentQuestionId">,
): boolean {
  const id = settings.consentQuestionId;
  if (!id) return true;
  if (!response.path.some((q) => q.id === id)) return false;
  return isTicked(response.answers[id]);
}

/** Whether the owner set a consent question and it was ticked: only then
 * is an app's own consent flag set. */
export function consentTicked(
  response: Pick<ResponseContext, "answers" | "path">,
  settings: Pick<MarketingSettings, "consentQuestionId">,
): boolean {
  return Boolean(settings.consentQuestionId) && hasConsent(response, settings);
}

export const NO_CONSENT = "No marketing consent";

/** The tags for a response: fixed ones, then the options chosen in the
 * tag question, each cut to `max` characters, without repeats. */
export function marketingTags(
  response: ResponseContext,
  settings: MarketingSettings,
  max = 100,
): string[] {
  const fromAnswer = settings.tagQuestionId
    ? asList(resolveSource(response, `answer:${settings.tagQuestionId}`))
    : [];
  // An outcome quiz (P3 spec 56): the outcome's key.
  if (settings.tagWithOutcome && response.outcome?.key)
    fromAnswer.push(response.outcome.key);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of [...settings.tags, ...fromAnswer]) {
    const tag = raw.trim().slice(0, max).trim();
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
  }
  return out.slice(0, 20);
}

/** The pseudo-field that splits a full name into first and last. */
export const FULL_NAME = "__full_name";
export const FULL_NAME_FIELD: FieldInfo = {
  key: FULL_NAME,
  label: "Full name (split into first and last name)",
  type: "text",
  required: false,
  supported: true,
};

/** "Priya Shah" → ["Priya", "Shah"]; "Priya" → ["Priya", ""]. */
export function splitName(value: MappingValue): [string, string] {
  const text = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  const at = text.indexOf(" ");
  return at === -1 ? [text, ""] : [text.slice(0, at), text.slice(at + 1)];
}

/**
 * A phone number in E.164, or null when it can't be one. Phone answers
 * are stored as the respondent's country code and number
 * ("+91 98220 12345"); spaces, dashes, dots and brackets are dropped.
 */
export function toE164(value: MappingValue): string | null {
  if (value === null) return null;
  const text = String(value)
    .trim()
    .replace(/[\s().-]/g, "");
  const m = /^(?:\+|00)([1-9]\d{6,14})$/.exec(text);
  return m ? `+${m[1]}` : null;
}

/** Splits the full-name pseudo-field into the app's two name fields and
 * returns the rest unchanged. */
export function withNames(
  fields: Record<string, MappingValue>,
  first: string,
  last: string,
): Record<string, MappingValue> {
  if (!(FULL_NAME in fields)) return fields;
  const { [FULL_NAME]: full, ...rest } = fields;
  const [a, b] = splitName(full);
  return {
    ...(a ? { [first]: a } : {}),
    ...(b ? { [last]: b } : {}),
    ...rest,
  };
}
