import { z } from "zod";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { NON_ANSWERABLE_TYPES } from "@/domains/forms/schema/question-types";
import { hiddenQuestionIds } from "@/domains/forms/hidden-ids";
import { limitedQuestions } from "@/domains/forms/option-limits";
import { questionReferences } from "@/domains/forms/references";
import type { Envelope } from "./crypto";

/**
 * Encrypted forms (P3 spec 38): the rules, with no I/O. Which questions
 * can be encrypted and why not, the form's settings, passphrase rules,
 * the shape of a submitted envelope and what the server checks about it,
 * and the text integrations get in place of an encrypted answer.
 */

export {
  RELOCK_CHOICES,
  DEFAULT_RELOCK_MINUTES,
  PASSPHRASE_MIN,
  PASSPHRASE_MAX,
  RESTORES_PER_HOUR,
  RESETS_PER_DAY,
  EXPORT_LIMIT,
  ENCRYPTED_FILE_MAX_BYTES,
  ROTATION_GRACE_MS,
  ENVELOPE_MAX_CHARS,
} from "./limits";
import {
  RELOCK_CHOICES,
  DEFAULT_RELOCK_MINUTES,
  ROTATION_GRACE_MS,
  ENVELOPE_MAX_CHARS,
} from "./limits";
export { ENCRYPTED_TEXT, ENCRYPTED_EMAIL_TEXT } from "./marker";
export const MUST_BE_ENCRYPTED = "This answer must be encrypted.";
export const LAST_READER_MESSAGE =
  "At least one person must be able to read this form's answers.";
export const ENCRYPTED_EDITS_REASON =
  "This form encrypts answers, so respondents can't edit them after sending: the server can't show them their encrypted answers.";
export const WRONG_PASSPHRASE = "That passphrase didn't unlock your key.";

// --- settings ------------------------------------------------------------------

export const EncryptionSettings = z.object({
  enabled: z.boolean(),
  scope: z.enum(["chosen", "whole"]).default("chosen"),
  questionIds: z.array(z.string().min(1).max(100)).max(500).default([]),
  relockMinutes: z
    .number()
    .int()
    .refine((n) => (RELOCK_CHOICES as readonly number[]).includes(n))
    .default(DEFAULT_RELOCK_MINUTES),
  /** "I understand" what stops working. */
  acknowledged: z.boolean().default(false),
  changedAt: z.string().max(40).optional(),
});
export type EncryptionSettings = z.infer<typeof EncryptionSettings>;

export function readEncryptionSettings(raw: unknown): EncryptionSettings | null {
  const parsed = EncryptionSettings.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

// --- which questions -----------------------------------------------------------

/** What else the form uses a question for, read by the server. */
export type EncryptionContext = {
  /** The email confirmation emails go to. */
  confirmationRecipientId?: string | null;
  /** The respondent portal's sign-in email (spec 31). */
  portalIdentityId?: string | null;
  /** Duplicate blocking's "same answer" question (P1 spec 8). */
  duplicateQuestionId?: string | null;
  /** The calculation a payment's amount comes from. */
  paymentVariableId?: string | null;
};

const PAYMENT_REASON = "Stripe and Razorpay need the amount and product.";
const MESSAGE_EMAIL_REASON =
  "This email is used to send messages. Turn that off first, or encrypt a different question.";
const HIDDEN_REASON =
  "Hidden fields come from the link, so they are already visible in it.";

/** Why a question can't be encrypted, or null when it can. */
export function encryptionBlockReason(
  schema: Pick<FormSchemaV1, "questions" | "calculations">,
  question: QuestionV1,
  context: EncryptionContext = {},
): string | null {
  if (NON_ANSWERABLE_TYPES.has(question.type)) return "This doesn't take an answer.";
  if (question.type === "products") return PAYMENT_REASON;
  if (
    context.paymentVariableId &&
    calculationReads(schema, context.paymentVariableId, question.id)
  )
    return PAYMENT_REASON;
  if (
    question.id === context.confirmationRecipientId ||
    question.id === context.portalIdentityId
  )
    return MESSAGE_EMAIL_REASON;
  if (hiddenQuestionIds(schema).has(question.id)) return HIDDEN_REASON;
  if (question.type === "booking")
    return "Bookings hold a slot on the server, so it needs the time chosen.";
  if (question.type === "signature")
    return "Signatures are sealed into documents on the server.";
  if (question.type === "media")
    return "Recordings are processed on the server, so they can't be encrypted.";
  if (question.type === "repeat_group")
    return "Repeating groups can't be encrypted yet. Encrypt the questions you ask once.";
  if (question.id === context.duplicateQuestionId)
    return "Duplicate blocking matches on this answer. Choose another question to match first.";
  if (question.type === "email" && question.settings.verify === true)
    return "Email codes are checked on the server against this address.";
  if (question.type === "dropdown" && question.settings.dependent)
    return "Dependent dropdowns are checked on the server, level by level.";
  if (limitedQuestions({ questions: [question] }).length > 0)
    return "Places per option are counted on the server.";
  return null;
}

export type EncryptableRow = {
  id: string;
  label: string;
  type: QuestionV1["type"];
  reason: string | null;
};

/** The questions for the settings list, in order, each with why it
 * can't be encrypted. Screens and page breaks are left out. */
export function encryptableQuestions(
  schema: FormSchemaV1,
  context: EncryptionContext = {},
): EncryptableRow[] {
  return [...schema.questions]
    .filter((q) => !NON_ANSWERABLE_TYPES.has(q.type))
    .sort((a, b) => a.order - b.order)
    .map((q) => ({
      id: q.id,
      label: q.label.replace(/\{\{[^}]*\}\}/g, "…").trim() || "Untitled",
      type: q.type,
      reason: encryptionBlockReason(schema, q, context),
    }));
}

/** The questions a response to this version encrypts: the chosen ones
 * (or every one, for the whole form) that can be. */
export function encryptedQuestionIds(
  schema: FormSchemaV1,
  settings: EncryptionSettings | null,
  context: EncryptionContext = {},
): string[] {
  if (!settings?.enabled) return [];
  const chosen = new Set(settings.questionIds);
  return encryptableQuestions(schema, context)
    .filter((q) => q.reason === null && (settings.scope === "whole" || chosen.has(q.id)))
    .map((q) => q.id);
}

/**
 * Would a change stop encrypting a question the form encrypts now? The
 * form and its other settings before and after the change (a draft
 * being published, a confirmation email's recipient, duplicate
 * blocking's question...). The first such question, with why, or null.
 * Questions already left out before the change, or gone after it, don't
 * count: only a question that would quietly go back to plain text.
 */
export function encryptionDowngrade(
  settings: EncryptionSettings | null,
  before: { schema: FormSchemaV1; context: EncryptionContext } | null,
  after: { schema: FormSchemaV1; context: EncryptionContext },
): { questionId: string; label: string; reason: string } | null {
  if (!settings?.enabled) return null;
  const was = before
    ? new Set(encryptedQuestionIds(before.schema, settings, before.context))
    : null;
  const wanted =
    settings.scope === "chosen"
      ? settings.questionIds.filter(
          (id) =>
            !was || was.has(id) || !before!.schema.questions.some((q) => q.id === id),
        )
      : [...(was ?? [])];
  for (const row of encryptableQuestions(after.schema, after.context)) {
    if (row.reason && wanted.includes(row.id))
      return { questionId: row.id, label: row.label, reason: row.reason };
  }
  return null;
}

/** What another setting says when it would use an encrypted question. */
export function downgradeMessage(found: { label: string; reason: string }): string {
  return `“${found.label}” is encrypted on this form, so it can't be used for this. Stop encrypting it in Settings → Encryption first.`;
}

/** What publishing says when the new version can't encrypt a question. */
export function publishDowngradeMessage(found: {
  label: string;
  reason: string;
}): string {
  return `“${found.label}” is encrypted on this form, but this version can't encrypt it: ${found.reason} Undo that change, or stop encrypting it in Settings → Encryption first.`;
}

/** Does a calculation (or one it uses) read this question? */
export function calculationReads(
  schema: Pick<FormSchemaV1, "calculations">,
  calculationId: string,
  questionId: string,
  seen = new Set<string>(),
): boolean {
  if (seen.has(calculationId)) return false;
  seen.add(calculationId);
  const calc = (schema.calculations ?? []).find(
    (c) => c.id === calculationId || c.name === calculationId,
  );
  if (!calc) return false;
  const text = JSON.stringify(calc);
  if (text.includes(`"${questionId}"`)) return true;
  return (schema.calculations ?? []).some(
    (other) =>
      other.id !== calc.id &&
      text.includes(`"${other.id}"`) &&
      calculationReads(schema, other.id, questionId, seen),
  );
}

/** Stored calculations that read an encrypted answer: the server can't
 * work them out, so they travel encrypted instead. */
export function calculationsReadingEncrypted(
  schema: Pick<FormSchemaV1, "calculations">,
  encryptedIds: readonly string[],
): string[] {
  return (schema.calculations ?? [])
    .filter((c) => encryptedIds.some((id) => calculationReads(schema, c.id, id)))
    .map((c) => c.name);
}

/** The encrypted questions whose answer the form's logic or show
 * conditions read. Past the first of them on the path, the server can't
 * follow the respondent's path, so it leaves blanks there to the
 * browser; before it, everything is checked as usual. */
export function encryptedBranchers(
  schema: FormSchemaV1,
  encryptedIds: readonly string[],
): string[] {
  return encryptedIds.filter((id) => {
    const refs = questionReferences(schema, id);
    return refs.ruleIds.length > 0 || refs.questionIds.length > 0;
  });
}

export function logicReadsEncrypted(
  schema: FormSchemaV1,
  encryptedIds: readonly string[],
): boolean {
  return encryptedBranchers(schema, encryptedIds).length > 0;
}

export { passphraseProblem, passphraseStrength } from "./passphrase";

// --- what a submission carries -------------------------------------------------

const JwkPublic = z.object({
  kty: z.literal("EC"),
  crv: z.literal("P-256"),
  x: z.string().regex(/^[A-Za-z0-9_-]{40,50}$/),
  y: z.string().regex(/^[A-Za-z0-9_-]{40,50}$/),
});

export const EnvelopeSchema = z.object({
  v: z.literal(1),
  kid: z.number().int().min(1),
  epk: JwkPublic,
  iv: z.string().regex(/^[A-Za-z0-9+/]{16}$/),
  ct: z
    .string()
    .min(24)
    .max(ENVELOPE_MAX_CHARS)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/),
});

export const SubmittedEncryption = z.object({
  envelope: EnvelopeSchema,
  /** The encrypted questions that have an answer inside. */
  answered: z.array(z.string().min(1).max(100)).max(500),
});
export type SubmittedEncryption = z.infer<typeof SubmittedEncryption>;

export const PublicJwkSchema = JwkPublic;

const Base64 = (min: number, max: number) =>
  z
    .string()
    .min(min)
    .max(max)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/);
const Fingerprint = z.string().regex(/^[0-9A-F]{4}( [0-9A-F]{4}){3}$/);

/** A personal key as the browser sends it: the public key, the private
 * key locked with the passphrase, and how it was locked. */
export const KeyInputSchema = z.object({
  publicKey: JwkPublic,
  encryptedPrivateKey: Base64(40, 5000),
  salt: Base64(24, 24),
  iterations: z.number().int().min(600_000).max(10_000_000),
  iv: Base64(16, 16),
  fingerprint: Fingerprint,
});

/** A form key's public half. */
export const FormKeyInputSchema = z.object({
  publicKey: JwkPublic,
  fingerprint: Fingerprint,
});

/** The form's private key wrapped for one member. */
export const GrantInputSchema = z.object({
  memberId: z.string().uuid(),
  wrapped: Base64(40, 5000),
  epk: JwkPublic,
  iv: Base64(16, 16),
});

export type FormKeyState = {
  version: number;
  /** The key before it, still taken for a short while after a rotation. */
  previous?: { version: number; retiredAt: string } | null;
};

export type EncryptionCheck =
  | { ok: true; answered: string[] }
  | { ok: false; status: 422 | 409; code: string; message: string; questionId?: string };

function hasValue(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.keys(value as object).length > 0;
  return true;
}

/**
 * What the server checks about an encrypted submission (server rules 1
 * and 2): no plain value for an encrypted question (422), an envelope
 * for the active key (or the one before it, within 10 minutes of a
 * rotation), and that the envelope only claims encrypted questions. It
 * never looks inside the ciphertext.
 */
export function checkEncryptedSubmission(input: {
  encryptedIds: readonly string[];
  answers: Record<string, unknown>;
  submitted: SubmittedEncryption | null | undefined;
  key: FormKeyState | null;
  now?: number;
}): EncryptionCheck {
  const ids = new Set(input.encryptedIds);
  if (ids.size === 0) {
    if (input.submitted)
      return {
        ok: false,
        status: 409,
        code: "encryption_changed",
        message: "This form's encryption changed. Reload the page and submit again.",
      };
    return { ok: true, answered: [] };
  }
  const plain = input.encryptedIds.find((id) => hasValue(input.answers[id]));
  if (plain)
    return {
      ok: false,
      status: 422,
      code: "must_be_encrypted",
      message: MUST_BE_ENCRYPTED,
      questionId: plain,
    };
  const submitted = input.submitted;
  if (!submitted || submitted.answered.length === 0) return { ok: true, answered: [] };
  if (!input.key)
    return {
      ok: false,
      status: 409,
      code: "encryption_changed",
      message: "This form's encryption changed. Reload the page and submit again.",
    };
  const kid = submitted.envelope.kid;
  const now = input.now ?? Date.now();
  const accepted =
    kid === input.key.version ||
    (input.key.previous?.version === kid &&
      now - Date.parse(input.key.previous.retiredAt) <= ROTATION_GRACE_MS);
  if (!accepted)
    return {
      ok: false,
      status: 409,
      code: "encryption_changed",
      message: "This form's encryption key changed. Reload the page and submit again.",
    };
  const stray = submitted.answered.find((id) => !ids.has(id));
  if (stray)
    return {
      ok: false,
      status: 422,
      code: "invalid_answer",
      message: "This answer isn't encrypted on this form.",
      questionId: stray,
    };
  return { ok: true, answered: [...new Set(submitted.answered)] };
}

/** Partial saves never keep an encrypted answer. */
export function withoutEncrypted<T extends Record<string, unknown>>(
  answers: T,
  encryptedIds: readonly string[],
): T {
  if (encryptedIds.length === 0) return answers;
  const out = { ...answers };
  for (const id of encryptedIds) delete out[id];
  return out;
}

// --- what integrations get -----------------------------------------------------

/** The response's encrypted questions that hold an answer, as stored. */
export function encryptedIdsOf(row: {
  encrypted_question_ids?: string[] | null;
}): string[] {
  return row.encrypted_question_ids ?? [];
}

export function isEnvelope(value: unknown): value is Envelope {
  return EnvelopeSchema.safeParse(value).success;
}
