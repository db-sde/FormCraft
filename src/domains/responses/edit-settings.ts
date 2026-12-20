import { z } from "zod";
import { isConsentQuestion } from "@/domains/leads/checks";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import type { QuestionType } from "@/domains/forms/schema/question-types";
import { exprRefs } from "@/domains/logic/calculations";
import type { PaymentConfig } from "@/domains/payments/config";

/**
 * Respondents edit their answers after submitting (P2 spec 6): the
 * form's settings and the rules the settings page, the edit page and
 * the server share. No server-only imports.
 */

export const EDIT_WINDOWS = ["1h", "24h", "7d", "30d", "date", "close"] as const;
export type EditWindow = (typeof EDIT_WINDOWS)[number];

export const EDIT_WINDOW_LABELS: Record<EditWindow, string> = {
  "1h": "1 hour after sending",
  "24h": "24 hours after sending",
  "7d": "7 days after sending",
  "30d": "30 days after sending",
  date: "Until a date",
  close: "Until the form closes",
};

const HOURS: Partial<Record<EditWindow, number>> = {
  "1h": 1,
  "24h": 24,
  "7d": 24 * 7,
  "30d": 24 * 30,
};

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

export const EditSettings = z.object({
  enabled: z.boolean(),
  /** A button on the ending page. */
  viaEnding: z.boolean().default(true),
  /** In the confirmation email (needs one on, to an email question). */
  viaEmail: z.boolean().default(true),
  window: z.enum(EDIT_WINDOWS).default("7d"),
  /** For "until a date": the last moment edits are allowed. */
  until: z.string().datetime({ offset: true }).optional(),
  /** Questions they can't change, besides the ones always locked. */
  locked: z.array(id).max(200).default([]),
  /** Edits per response, 1 to 20; absent = no limit. */
  maxEdits: z.number().int().min(1).max(20).optional(),
  /** Email the owner what changed (the form's notification settings). */
  notify: z.boolean().default(true),
  /** response.updated to webhooks, Sheets updates the same row. */
  integrations: z.boolean().default(true),
});
export type EditSettings = z.infer<typeof EditSettings>;

export function readEditSettings(raw: unknown): EditSettings | null {
  const parsed = EditSettings.safeParse(raw);
  return parsed.success && parsed.data.enabled ? parsed.data : null;
}

/** When a link issued at `sentAt` stops working; null = while the form
 * stays open ("until the form closes"). */
export function editExpiry(settings: EditSettings, sentAt: Date): Date | null {
  const hours = HOURS[settings.window];
  if (hours) return new Date(sentAt.getTime() + hours * 3_600_000);
  if (settings.window === "date" && settings.until) return new Date(settings.until);
  return null;
}

/**
 * Answers that are evidence, money or a booking: never changed from an
 * edit link. Uploads (files, signatures, recordings) can't be replaced
 * once sent in this build; payments and orders are fixed once quoted;
 * a booking is changed from its own manage link; consent is a record of
 * what was agreed.
 */
export const ALWAYS_LOCKED_TYPES: ReadonlySet<QuestionType> = new Set<QuestionType>([
  "file_upload",
  "signature",
  "media",
  "products",
  "booking",
  "consent",
]);

const NOT_ANSWERS: ReadonlySet<QuestionType> = new Set<QuestionType>([
  "welcome_screen",
  "statement",
  "page_break",
]);

export type LockReason =
  "type" | "payment" | "verified" | "consent" | "recipient" | "owner";

export const LOCK_REASON_TEXT: Record<LockReason, string> = {
  type: "this kind of answer is always kept",
  payment: "it sets the price",
  verified: "it was confirmed with a code",
  consent: "it's in the response's consent certificate",
  recipient: "it receives the link",
  owner: "",
};

/** Scored forms (quizzes, assessments): edits are off, since people
 * could change answers after seeing their score. */
export function editsUnavailableReason(schema: FormSchemaV1): string | null {
  const scored =
    // Outcome quizzes (P3 spec 56).
    !!schema.outcomes?.on ||
    (schema.variables?.length ?? 0) > 0 ||
    schema.questions.some(
      (q) =>
        "options" in q.settings &&
        Array.isArray(q.settings.options) &&
        q.settings.options.some((o: { correct?: boolean }) => o.correct === true),
    );
  return scored
    ? "Not on quiz and score forms: people could change answers after seeing their score."
    : null;
}

/** The questions a payment's amount depends on: order blocks, and the
 * questions a charged calculation reads (directly or through others). */
function paymentInputs(schema: FormSchemaV1, payment: PaymentConfig | null): Set<string> {
  const out = new Set<string>();
  if (!payment) return out;
  for (const q of schema.questions) if (q.type === "products") out.add(q.id);
  const calcs = schema.calculations ?? [];
  const seen = new Set<string>();
  const visit = (calcId: string) => {
    if (seen.has(calcId)) return;
    seen.add(calcId);
    const calc = calcs.find((c) => c.id === calcId);
    if (!calc) return;
    const refs = exprRefs(calc.expr);
    refs.questions.forEach((qid) => out.add(qid));
    refs.calcs.forEach(visit);
  };
  if (payment.amountVariableId) visit(payment.amountVariableId);
  return out;
}

/**
 * Every locked question with why: always-locked types, what sets a
 * payment's price, email addresses confirmed with a code, consent
 * questions when certificates are kept (P2 spec 5: a certificate is
 * sealed at submit and an edit must not make it wrong), and the owner's
 * picks.
 */
export function lockedQuestions(
  schema: FormSchemaV1,
  settings: Pick<EditSettings, "locked">,
  payment: PaymentConfig | null,
  options: {
    verifiedEmails?: boolean;
    /** The question the confirmation email (and the link) goes to. */
    recipient?: string | null;
    /** The response has a consent certificate, or (Settings) the form
     * keeps them. */
    consentCertificates?: boolean;
  } = {},
): Map<string, LockReason> {
  const pay = paymentInputs(schema, payment);
  const out = new Map<string, LockReason>();
  for (const q of schema.questions) {
    if (NOT_ANSWERS.has(q.type)) continue;
    if (ALWAYS_LOCKED_TYPES.has(q.type)) out.set(q.id, "type");
    else if (pay.has(q.id)) out.set(q.id, "payment");
    else if (options.verifiedEmails !== false && isCodeVerified(q))
      out.set(q.id, "verified");
    else if (options.consentCertificates && isConsentQuestion(q))
      out.set(q.id, "consent");
    else if (options.recipient === q.id) out.set(q.id, "recipient");
    else if (settings.locked.includes(q.id)) out.set(q.id, "owner");
  }
  return out;
}

function isCodeVerified(q: QuestionV1): boolean {
  return q.type === "email" && q.settings.verify === true;
}

/**
 * What the respondent chose in a consent answer, without what the server
 * added when it was sent (when, which notice, its wording). An edit page
 * sends back only the choice, so a locked consent compares on that
 * (retest HF-85: Update always failed on "This can't be changed.").
 */
export function consentChoice(question: QuestionV1, value: unknown): unknown {
  const record =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  if (question.type === "consent") {
    if (!record) return value;
    return { acknowledged: record.acknowledged === true, optIn: record.optIn === true };
  }
  if (question.type === "checkbox" && question.settings.consent) {
    return record ? record.value === true : value === true;
  }
  return value;
}

/** Whether an answer counts as the same (locked answers must be). */
export function sameAnswer(a: unknown, b: unknown): boolean {
  return stable(a) === stable(b);
}

function stable(value: unknown): string {
  if (value === undefined || value === null || value === "") return "∅";
  if (Array.isArray(value))
    return value.length ? `[${value.map(stable).join(",")}]` : "∅";
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined && v !== null && v !== "")
      .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0));
    return entries.length
      ? `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`).join(",")}}`
      : "∅";
  }
  return JSON.stringify(value);
}

/** The questions whose answers differ between two versions. */
export function changedQuestions(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): string[] {
  const ids = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...ids].filter((qid) => !sameAnswer(before[qid], after[qid]));
}
