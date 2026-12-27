import { z } from "zod";
import { readableTitle } from "@/domains/logic/recall-pattern";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";

/**
 * Abandoned-form recovery emails (P3 spec 62): the rules both the
 * settings page and the server use. Client-safe.
 */

export const DELAY_CHOICES = [30, 60, 180, 360, 1440] as const;
export const SECOND_CHOICES = [24, 48] as const;
export const LINK_DAY_CHOICES = [3, 7, 14] as const;
export const KEEP_DAY_CHOICES = [7, 30, 90] as const;

/** At most this many recovery emails a day for one form. */
export const FORM_DAILY_LIMIT = 500;
/** One email per address per form in this many days. */
export const PER_ADDRESS_DAYS = 7;
/** A submission this long after an email counts as recovered. */
export const RECOVERED_WITHIN_DAYS = 7;
/** A response with the same address this recent means they finished. */
export const SAME_EMAIL_DAYS = 30;

export const DEFAULT_SUBJECT = "You didn't finish {form title}";
export const DEFAULT_MESSAGE =
  "Hi {First name}, you started {form title} on {start date} but didn't get to the end. Your answers are saved, so it takes a minute to finish.";
export const DEFAULT_TICKBOX =
  "Email me a link to finish later if I don't complete this form.";

export function defaultNotice(second: boolean): string {
  return `We save your answers as you go. If you don't finish, we'll email you ${second ? "up to twice" : "once"} with a link to pick up where you left off.`;
}

export const DELAY_LABELS: Record<(typeof DELAY_CHOICES)[number], string> = {
  30: "30 minutes",
  60: "1 hour",
  180: "3 hours",
  360: "6 hours",
  1440: "24 hours",
};

export const ConsentMode = z.enum(["auto", "notice", "tickbox"]);
export type ConsentMode = z.infer<typeof ConsentMode>;

export const RecoverySettingsInput = z.object({
  enabled: z.boolean(),
  emailQuestionId: z.string().min(1).max(100).nullable(),
  delayMinutes: z.union([
    z.literal(30),
    z.literal(60),
    z.literal(180),
    z.literal(360),
    z.literal(1440),
  ]),
  secondAfterHours: z.union([z.literal(24), z.literal(48)]).nullable(),
  linkDays: z.union([z.literal(3), z.literal(7), z.literal(14)]),
  keepDays: z.union([z.literal(7), z.literal(30), z.literal(90)]),
  consentMode: ConsentMode,
  noticeText: z.string().trim().max(200).nullable(),
  tickboxText: z.string().trim().max(200).nullable(),
  excludedQuestionIds: z.array(z.string().min(1).max(100)).max(100),
  subject: z.string().trim().max(120).nullable(),
  message: z.string().trim().max(1000).nullable(),
});
export type RecoverySettingsInput = z.infer<typeof RecoverySettingsInput>;

export const RECOVERY_DEFAULTS: RecoverySettingsInput = {
  enabled: false,
  emailQuestionId: null,
  delayMinutes: 60,
  secondAfterHours: null,
  linkDays: 7,
  keepDays: 30,
  consentMode: "auto",
  noticeText: null,
  tickboxText: null,
  excludedQuestionIds: [],
  subject: null,
  message: null,
};

/** Questions whose answers are never kept in unfinished responses:
 * payments and signatures (encrypted questions too, once they exist). */
export function neverSaved(question: QuestionV1): boolean {
  return question.type === "products" || question.type === "signature";
}

/** The email questions recovery can use: visible ones (no show rule). */
export function emailQuestions(schema: FormSchemaV1): { id: string; label: string }[] {
  return schema.questions
    .filter((q) => q.type === "email" && !q.visibleIf)
    .map((q) => ({ id: q.id, label: readableTitle(q.label, schema.questions, "Email") }));
}

/** The countries that see a tickbox under "Automatic": the EU, the
 * rest of the EEA, and the UK. */
export const TICKBOX_COUNTRIES = new Set([
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR",
  "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK",
  "SI", "ES", "SE", "IS", "LI", "NO", "GB",
]); // prettier-ignore

/** What a visitor sees: a notice or a tickbox. No country means the
 * tickbox. */
export function consentFor(
  mode: ConsentMode,
  country: string | null,
): "notice" | "tickbox" {
  if (mode !== "auto") return mode;
  if (!country || !/^[A-Z]{2}$/.test(country)) return "tickbox";
  return TICKBOX_COUNTRIES.has(country) ? "tickbox" : "notice";
}

export function consentText(
  settings: Pick<
    RecoverySettingsInput,
    "noticeText" | "tickboxText" | "secondAfterHours"
  >,
  kind: "notice" | "tickbox",
): string {
  if (kind === "tickbox") return settings.tickboxText?.trim() || DEFAULT_TICKBOX;
  return settings.noticeText?.trim() || defaultNotice(settings.secondAfterHours !== null);
}

export const EMAIL_PATTERN = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]{2,}$/;

/**
 * Fills {form title}, {start date} and {Question title} pipes. A pipe
 * with nothing to fill goes with the space before it: "Hi {First
 * name}," becomes "Hi,".
 */
export function fillRecovery(text: string, values: Record<string, string>): string {
  const lower = new Map(
    Object.entries(values).map(([k, v]) => [k.trim().toLowerCase(), v.trim()]),
  );
  return text
    .replace(/\s*\{([^{}\n]{1,80})\}/g, (match, key: string) => {
      const value = lower.get(key.trim().toLowerCase()) ?? "";
      if (!value) return "";
      return match.slice(0, match.indexOf("{")) + value;
    })
    .trim();
}

/** "You're 3 of 5 pages in", or questions for a one-at-a-time form. */
export function progressText(reached: number, total: number, unit: "page" | "question") {
  return `You're ${reached} of ${total} ${unit}s in`;
}

export const SKIP_REASONS = {
  submitted: "Submitted",
  opted_out: "Opted out",
  suppressed: "Suppressed",
  already_emailed: "Already emailed",
  form_closed: "Form not taking responses",
  test: "Test response",
  daily_cap: "Daily cap reached",
  turned_off: "Turned off",
  form_cap: "Form's daily limit",
} as const;
export type SkipReason = keyof typeof SKIP_REASONS;

/** "15 Dec", in the workspace's time zone. */
export function shortDay(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone,
  }).format(new Date(iso));
}
