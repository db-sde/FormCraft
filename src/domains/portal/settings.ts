import { z } from "zod";
import { readableTitle } from "@/domains/logic/recall-pattern";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";

/**
 * Respondent portal settings (P3 spec 31, screen portal-01): one portal
 * per workspace, forms join one by one.
 */

export const DEFAULT_WELCOME = "See the forms you've sent us and where each one stands.";
export const SESSION_DAYS = [1, 7, 30] as const;

const email = z
  .string()
  .trim()
  .max(254)
  .email("Enter an email address, like admissions@example.com.");

export const PortalSettingsInput = z.object({
  enabled: z.boolean(),
  name: z
    .string()
    .trim()
    .min(3, "The portal name needs 3 to 60 characters.")
    .max(60, "The portal name needs 3 to 60 characters."),
  welcome: z
    .string()
    .trim()
    .max(300, "Keep the welcome text to 300 characters.")
    .nullable(),
  helpEmail: email.nullable().or(z.literal("").transform(() => null)),
  sessionDays: z.union([z.literal(1), z.literal(7), z.literal(30)]),
  sharedComputers: z.boolean(),
});
export type PortalSettingsInput = z.infer<typeof PortalSettingsInput>;

export const PortalFormInput = z.object({
  formId: z.string().uuid(),
  identityQuestionId: z.string().min(1).max(80),
  showAnswers: z.boolean(),
  hiddenQuestionIds: z.array(z.string().min(1).max(80)).max(500),
  showStatus: z.boolean(),
  showDocuments: z.boolean(),
});
export type PortalFormInput = z.infer<typeof PortalFormInput>;

/** Screens and layout that hold no answer of the respondent's own. */
const NOT_ANSWERS = new Set([
  "statement",
  "page_break",
  "welcome_screen",
  "divider",
  "html",
  "image",
  "media",
  "embed",
  "gif",
  "video_link",
]);

/** The form's email questions, in order: who a response can belong to. */
export function emailQuestions(schema: FormSchemaV1): { id: string; label: string }[] {
  return [...schema.questions]
    .sort((a, b) => a.order - b.order)
    .filter((q) => q.type === "email")
    .map((q) => ({ id: q.id, label: readableTitle(q.label, schema.questions, "Email") }));
}

/**
 * Hidden fields, calculations and scores are never shown: they aren't
 * questions (they live on the response), so the portal leaves them out
 * altogether. Questions taken off the live form stay hidden too.
 */
export function defaultHidden(schema: FormSchemaV1): string[] {
  return schema.questions.filter((q) => q.hiddenFromRespondents).map((q) => q.id);
}

/** The questions a portal may show, in form order. */
export function answerQuestions(schema: FormSchemaV1) {
  return [...schema.questions]
    .sort((a, b) => a.order - b.order)
    .filter((q) => !NOT_ANSWERS.has(q.type as string));
}

/** Why a form can't join, or null. */
export function joinProblem(schema: FormSchemaV1): string | null {
  return emailQuestions(schema).length === 0
    ? "Add an email question so we know whose response it is"
    : null;
}

/** Trimmed and lowercased; nothing else, so dots in Gmail addresses count. */
export function normaliseEmail(value: string): string {
  return value.trim().toLowerCase();
}
