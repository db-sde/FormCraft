import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { AppInfo } from "./catalog";

/**
 * The rules an email-marketing link (P2 spec 2) must meet to be saved,
 * shared by the panel (to say why) and the server (to refuse). Safe to
 * import in the browser.
 */

/** The mapping sources that hold an email address: an Email question,
 * or the email part of a Contact info question. */
export function emailSources(schema: FormSchemaV1 | null): string[] {
  const out: string[] = [];
  for (const q of [...(schema?.questions ?? [])].sort((a, b) => a.order - b.order)) {
    if (q.type === "email") out.push(`answer:${q.id}`);
    if (q.type === "contact_info" && q.settings.fields.includes("email"))
      out.push(`answer:${q.id}.email`);
  }
  return out;
}

/** The form's consent question (P2 spec 5), if it has one. */
export function consentQuestionId(schema: FormSchemaV1 | null): string | undefined {
  return [...(schema?.questions ?? [])]
    .sort((a, b) => a.order - b.order)
    .find(
      (q) =>
        (q.type === "checkbox" || q.type === "yes_no") &&
        (q.settings as { consent?: boolean }).consent === true,
    )?.id;
}

export const NO_EMAIL_QUESTION = (app: string) =>
  `This form has no email question, so ${app} has nobody to add. Add an Email question (or Contact info with email), then come back.`;

/** Why these settings can't be saved for an email app, or null. */
export function marketingProblem(
  app: Pick<AppInfo, "label" | "marketing" | "provider">,
  settings: Record<string, unknown>,
  schema: FormSchemaV1 | null,
): string | null {
  if (!app.marketing) return null;
  const emails = emailSources(schema);
  if (!emails.length) return NO_EMAIL_QUESTION(app.label);
  if (!emails.includes(String(settings.emailSource ?? "")))
    return "Choose the email question for the email address.";
  const questions = schema?.questions ?? [];
  const consent = settings.consentQuestionId;
  if (consent) {
    const q = questions.find((x) => x.id === consent);
    if (!q || (q.type !== "checkbox" && q.type !== "yes_no"))
      return "The consent question must be a checkbox or yes/no question.";
  } else if (settings.lawfulBasis !== true) {
    return "Choose the consent box people tick, or confirm you have another lawful reason to email them.";
  }
  const tagQ = settings.tagQuestionId;
  if (tagQ) {
    const q = questions.find((x) => x.id === tagQ);
    if (!q || !["single_select", "multi_select", "dropdown"].includes(q.type))
      return "Tags can only come from a choice question.";
  }
  if (app.provider === "brevo" && settings.doubleOptIn === true && !settings.templateId)
    return "Choose the confirmation email for double opt-in.";
  return null;
}
