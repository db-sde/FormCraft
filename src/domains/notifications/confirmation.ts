import "server-only";
import { markEncrypted } from "@/domains/encryption/marker";
import { savedOutcome, type SavedOutcome } from "@/domains/quiz/outcomes";
import { gameOutput } from "@/domains/gamification/output";
import {
  documentsForEmail,
  withDocumentLinks,
  deliverDocuments,
  markEmailedToRespondent,
  type DocumentDelivery,
} from "@/domains/doc-templates/jobs";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { readTestSettings } from "@/domains/testing/settings";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { compileFormSchema, parseFormSchema } from "@/domains/forms/schema";
import { translateSchema } from "@/domains/forms/i18n";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { takeQuota } from "@/domains/billing/quotas";
import { renderRecall } from "@/domains/logic/recall";
import { walkForm } from "@/domains/logic/walk";
import { renderEmailHtml, type EmailBrand } from "./email-layout";
import { workspaceEmailBrand } from "./branding";
import { routedSender } from "@/domains/smtp/queue";
import { emailLabel } from "@/domains/smtp/settings";
import {
  mergeContextFromResponse,
  templateForSend,
} from "@/domains/email-templates/queries";
import { renderForSend } from "@/domains/email-templates/send";
import { loadResponseContext } from "@/domains/responses/context";

type Client = SupabaseClient<Database>;

/**
 * Respondent confirmation emails (PRD P2.18). Built so the feature can't
 * be turned into a mail cannon: the recipient is only ever the address
 * the respondent typed into this form's chosen email question; one
 * email per response (claimed in confirmation_email_log first); none for
 * spam-flagged responses; a daily cap per form; and the creator's text
 * is plain text, escaped into the standard layout — never raw HTML.
 */

export const DAILY_CONFIRMATIONS_PER_FORM = 500;

export const ConfirmationSettings = z.object({
  enabled: z.boolean(),
  recipientQuestionId: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,64}$/)
    .nullable(),
  subject: z.string().trim().min(1).max(150),
  body: z.string().trim().min(1).max(4000),
  ctaLabel: z.string().trim().max(60).nullable(),
  ctaUrl: z
    .string()
    .trim()
    .max(2000)
    .regex(/^https:\/\/\S+$/, "The button link must start with https://")
    .nullable(),
});
export type ConfirmationSettings = z.infer<typeof ConfirmationSettings>;

export const DEFAULT_CONFIRMATION: ConfirmationSettings = {
  enabled: false,
  recipientQuestionId: null,
  subject: "Thanks for your response",
  body: "We've got your answers. Thank you!",
  ctaLabel: null,
  ctaUrl: null,
};

/** Questions whose answer can be the recipient: email questions and
 * contact blocks that ask for an email. */
export function emailQuestions(schema: FormSchemaV1): QuestionV1[] {
  return schema.questions.filter(
    (q) =>
      q.type === "email" ||
      (q.type === "contact_info" &&
        (q.settings as { fields?: string[] }).fields?.includes("email")),
  );
}

export async function getConfirmationSettings(
  supabase: Client,
  formId: string,
): Promise<ConfirmationSettings> {
  const { data } = await supabase
    .from("confirmation_emails")
    .select("*")
    .eq("form_id", formId)
    .maybeSingle();
  if (!data) return DEFAULT_CONFIRMATION;
  return {
    enabled: data.enabled,
    recipientQuestionId: data.recipient_question_id,
    subject: data.subject,
    body: data.body,
    ctaLabel: data.cta_label,
    ctaUrl: data.cta_url,
  };
}

export async function saveConfirmationSettings(
  supabase: Client,
  formId: string,
  settings: ConfirmationSettings,
): Promise<void> {
  const { error } = await supabase.from("confirmation_emails").upsert({
    form_id: formId,
    enabled: settings.enabled,
    recipient_question_id: settings.recipientQuestionId,
    subject: settings.subject,
    body: settings.body,
    cta_label: settings.ctaLabel || null,
    cta_url: settings.ctaUrl || null,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}

const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

/** The respondent's address from the chosen question, if it's valid. */
export function recipientFrom(
  question: QuestionV1 | undefined,
  answer: unknown,
): string | null {
  if (!question) return null;
  const value =
    question.type === "contact_info"
      ? (answer as { email?: unknown } | null)?.email
      : answer;
  if (typeof value !== "string") return null;
  const email = value.trim();
  return email.length <= 254 && EMAIL.test(email) ? email : null;
}

/** The email for a response: recall filled in, plain text only. */
export function buildConfirmationEmail(input: {
  settings: ConfirmationSettings;
  schema: FormSchemaV1;
  answers: Record<string, unknown>;
  variables: Record<string, unknown>;
  hidden: Record<string, string>;
  to: string;
  brand?: EmailBrand;
  /** Outcome quizzes (P3 spec 56): for {{outcome}}. */
  outcome?: SavedOutcome | null;
  /** Reward games (P3 spec 58): {{reward.prize}}, {{reward.code}} and
   * {{game.points}}. */
  reward?: { prize: string; code: string | null } | null;
  gamePoints?: number | null;
}) {
  const source = {
    schema: input.schema,
    answers: input.answers,
    variables: input.variables as Record<string, never>,
    hidden: input.hidden,
    outcome: input.outcome ?? null,
    reward: input.reward ?? null,
    gamePoints: input.gamePoints ?? null,
  };
  // Newlines and tabs in a subject line could be header tricks.
  const subject = renderRecall(input.settings.subject, source)
    .replace(/[\r\n\t]+/g, " ")
    .slice(0, 200);
  const body = renderRecall(input.settings.body, source);
  const cta =
    input.settings.ctaUrl && input.settings.ctaLabel
      ? { label: input.settings.ctaLabel, href: input.settings.ctaUrl }
      : null;
  return {
    subject,
    text: cta ? `${body}\n\n${cta.label}: ${cta.href}` : body,
    html: renderEmailHtml({
      tag: input.schema.meta.title.slice(0, 40),
      tagColor: "#c93a23",
      title: subject,
      body,
      button: cta ?? undefined,
      fine: "You're getting this because you filled in this form.",
      sentTo: input.to,
      brand: input.brand,
    }),
  };
}

/** Adds "Keep this link to change your answers" to an email (P2 spec 6),
 * under the creator's own template too. */
export function withEditLink<T extends { html: string; text: string }>(
  email: T,
  link: string,
): T {
  const href = link.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const block = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding:16px 24px;font-family:Arial, Helvetica, sans-serif;font-size:14px;line-height:1.6;color:#17181c;text-align:center;">Keep this link to change your answers:<br><a href="${href}" target="_blank" style="color:#c93a23;font-weight:bold;word-break:break-all;">Change my answers</a></td></tr></table>`;
  const at = email.html.lastIndexOf("</body>");
  return {
    ...email,
    html:
      at >= 0
        ? email.html.slice(0, at) + block + email.html.slice(at)
        : email.html + block,
    text: `${email.text}\n\nKeep this link to change your answers: ${link}`,
  };
}

/** Adds the prize and its code to an email (P3 spec 58) when the
 * message doesn't already show the code through {{reward.code}}. */
export function withReward<T extends { html: string; text: string }>(
  email: T,
  reward: { prize: string; code: string | null },
): T {
  if (!reward.code || email.text.includes(reward.code)) return email;
  const esc = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const block = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding:16px 24px;font-family:Arial, Helvetica, sans-serif;font-size:14px;line-height:1.6;color:#17181c;text-align:center;">You won ${esc(reward.prize)}. Your code:<br><span style="display:inline-block;margin-top:6px;padding:8px 14px;border:1px dashed #c93a23;border-radius:8px;font-family:monospace;font-size:18px;font-weight:bold;letter-spacing:1px;">${esc(reward.code)}</span></td></tr></table>`;
  const at = email.html.lastIndexOf("</body>");
  return {
    ...email,
    html:
      at >= 0
        ? email.html.slice(0, at) + block + email.html.slice(at)
        : email.html + block,
    text: `${email.text}\n\nYou won ${reward.prize}. Your code: ${reward.code}`,
  };
}

export type ConfirmationResult =
  | { sent: true }
  | {
      sent: false;
      reason:
        | "not_enabled"
        | "not_on_plan"
        | "no_recipient"
        | "already_handled"
        | "daily_cap"
        | "email_quota"
        | "no_api_key"
        | "spam"
        | "send_failed"
        /** A test (P3 spec 55) whose link has the confirmation off, or
         * whose address isn't a member of the workspace. */
        | "test_off"
        | "test_outside_workspace";
    };

/** The email's subject, message and button in `language`, line by line
 * where a current translation is on record (P2 spec 10): one made from
 * today's text and not waiting for a look. Otherwise the original. */
export async function translatedConfirmation(
  admin: Client,
  formId: string,
  language: string,
  settings: ConfirmationSettings,
): Promise<ConfirmationSettings> {
  const { data } = await admin
    .from("form_translations")
    .select("key, text, source_text, needs_look")
    .eq("form_id", formId)
    .eq("lang", language)
    .in("key", ["email.subject", "email.body", "email.cta"]);
  const pick = (key: string, source: string) => {
    const row = (data ?? []).find((r) => r.key === key);
    return row && !row.needs_look && row.text.trim() && row.source_text === source
      ? row.text
      : source;
  };
  return {
    ...settings,
    subject: pick("email.subject", settings.subject),
    body: pick("email.body", settings.body),
    ctaLabel: settings.ctaLabel
      ? pick("email.cta", settings.ctaLabel)
      : settings.ctaLabel,
  };
}

/** Sends the confirmation for a completed response, at most once.
 * Never throws: it runs after the response is saved. Service role. */
/** Whether this address belongs to a member of the workspace. */
export async function isMemberEmail(
  admin: Client,
  workspaceId: string,
  email: string,
): Promise<boolean> {
  const { data } = await admin
    .from("workspace_members")
    .select("profiles!inner(email)")
    .eq("workspace_id", workspaceId);
  const wanted = email.trim().toLowerCase();
  return (data ?? []).some(
    (m) =>
      (m.profiles as { email: string | null } | null)?.email?.toLowerCase() === wanted,
  );
}

/**
 * Who a response's confirmation goes to, and whether it may go at all:
 * the form's setting, the plan, the address typed into the chosen email
 * question, and a test's limits. The confirmation and a document sent
 * on its own afterwards (bug list HF-101) both ask here.
 */
async function confirmationRecipient(admin: Client, responseId: string) {
  const { data: response } = await admin
    .from("responses")
    .select(
      "form_id, form_version_id, status, spam_suspected, hidden_fields, random_seed, completed_at, language, is_test, encrypted_question_ids, forms!inner(workspace_id), form_test_links(settings)",
    )
    .eq("id", responseId)
    .single();
  if (!response || response.status !== "completed")
    return { ok: false, reason: "no_recipient" } as const;
  if (response.spam_suspected) return { ok: false, reason: "spam" } as const;

  const settings = await getConfirmationSettings(admin, response.form_id);
  if (!settings.enabled || !settings.recipientQuestionId) {
    return { ok: false, reason: "not_enabled" } as const;
  }
  const workspaceId = (response.forms as { workspace_id: string }).workspace_id;
  const { entitlements } = await getWorkspacePlan(admin, workspaceId);
  if (!entitlements.confirmation_emails)
    return { ok: false, reason: "not_on_plan" } as const;

  const [{ data: version }, { data: answerRows }] = await Promise.all([
    admin
      .from("form_versions")
      .select("schema")
      .eq("id", response.form_version_id)
      .single(),
    admin.from("answers").select("question_id, value").eq("response_id", responseId),
  ]);
  const schema = parseFormSchema(version!.schema);
  const answers = Object.fromEntries(
    (answerRows ?? []).map((a) => [a.question_id, a.value]),
  );
  const question = schema.questions.find((q) => q.id === settings.recipientQuestionId);
  const to = recipientFrom(question, answers[settings.recipientQuestionId]);
  if (!to) return { ok: false, reason: "no_recipient" } as const;
  // A test never emails anyone outside the workspace, so a colleague
  // typing a customer's address can't reach that customer.
  if (response.is_test) {
    const testSettings = readTestSettings(
      (response.form_test_links as { settings: Json } | null)?.settings,
    );
    if (testSettings.confirmation === "off")
      return { ok: false, reason: "test_off" } as const;
    if (!(await isMemberEmail(admin, workspaceId, to)))
      return { ok: false, reason: "test_outside_workspace" } as const;
  }
  return {
    ok: true,
    response,
    settings,
    workspaceId,
    entitlements,
    schema,
    answers,
    to,
  } as const;
}

export async function sendConfirmationEmail(
  admin: Client,
  responseId: string,
  options: {
    send?: (message: {
      to: string;
      subject: string;
      html: string;
      text: string;
      fromName?: string;
      from?: string;
      replyTo?: string;
      attachments?: { filename: string; content: Uint8Array }[];
    }) => Promise<boolean>;
    /** The respondent's edit link (P2 spec 6), when the form sends it by
     * email. Only this first send has it: the database keeps no copy. */
    editLink?: string;
  } = {},
): Promise<ConfirmationResult> {
  try {
    const found = await confirmationRecipient(admin, responseId);
    if (!found.ok) return { sent: false, reason: found.reason };
    const { response, settings, workspaceId, entitlements, schema, answers, to } = found;

    // Haikuform's email, or the workspace's own mail server when it has
    // one on (P3 spec 39).
    const routed = options.send ? null : routedSender(admin);
    const send =
      options.send ??
      (routed
        ? async (message: {
            to: string;
            subject: string;
            html: string;
            text: string;
            fromName?: string;
            from?: string;
            replyTo?: string;
            attachments?: { filename: string; content: Uint8Array }[];
          }) => {
            const result = await routed({
              ...message,
              to: [message.to],
              idempotencyKey: `confirmation/${responseId}`,
              smtp: { workspaceId, label: emailLabel("confirmation", [message.to]) },
            });
            return result.ok;
          }
        : null);
    if (!send) return { sent: false, reason: "no_api_key" };

    const since = new Date(Date.now() - 86_400_000).toISOString();
    const { count } = await admin
      .from("confirmation_email_log")
      .select("response_id", { count: "exact", head: true })
      .eq("form_id", response.form_id)
      .eq("status", "sent")
      .gte("created_at", since);
    if ((count ?? 0) >= DAILY_CONFIRMATIONS_PER_FORM)
      return { sent: false, reason: "daily_cap" };
    // One email from the workspace's monthly allowance (pricing doc).
    if (!(await takeQuota(admin, workspaceId, "emails", 1, { entitlements })))
      return { sent: false, reason: "email_quota" };

    // Claim the send: a second call for the same response stops here.
    const { error: claimError } = await admin
      .from("confirmation_email_log")
      .insert({ response_id: responseId, form_id: response.form_id, status: "sending" });
    if (claimError) return { sent: false, reason: "already_handled" };

    const hidden = Object.fromEntries(
      Object.entries((response.hidden_fields ?? {}) as Record<string, unknown>).filter(
        (e): e is [string, string] => typeof e[1] === "string",
      ),
    );
    const walk = walkForm(compileFormSchema(schema), answers, {
      hidden,
      seed: response.random_seed ?? undefined,
      now: response.completed_at ? new Date(response.completed_at) : undefined,
    });
    const { brand, fromName, from } = await workspaceEmailBrand(admin, workspaceId);
    // In the language they filled the form in, when it's one of the
    // form's other languages (P2 spec 10).
    const language =
      response.language &&
      response.language !== (schema.languages?.default ?? "en") &&
      (schema.languages?.others as string[] | undefined)?.includes(response.language)
        ? response.language
        : null;
    // The creator's own template (Starter and up), else the standard one.
    const stored = await templateForSend(
      admin,
      workspaceId,
      { kind: "confirmation", formId: response.form_id },
      entitlements,
    );
    const responseCtx = stored ? await loadResponseContext(admin, responseId) : null;
    // The prize and code drawn at submit (P3 spec 58).
    const game = await gameOutput(admin, response.form_id, responseId).catch(() => null);
    const email =
      stored && responseCtx
        ? await renderForSend(admin, {
            workspaceId,
            stored,
            merge: mergeContextFromResponse(responseCtx),
            theme: schema.theme,
            footerReason: `You're getting this because you filled in “${schema.meta.title}”.`,
          })
        : {
            ...buildConfirmationEmail({
              brand,
              settings: language
                ? await translatedConfirmation(
                    admin,
                    response.form_id,
                    language,
                    settings,
                  )
                : settings,
              schema: language ? translateSchema(schema, language) : schema,
              // Encrypted answers (P3 spec 38) say so, never blank.
              answers: markEncrypted(answers, response.encrypted_question_ids),
              variables: walk.variables,
              hidden,
              to,
              // The same scoring as at submit (this response's version).
              outcome: walk.outcome ? savedOutcome(walk.outcome) : null,
              reward: game?.reward
                ? { prize: game.reward.prize, code: game.reward.code }
                : null,
              gamePoints: game?.points ?? null,
            }),
            fromName,
            from,
          };
    // Documents from the owner's templates (P3 spec 29) set to go with
    // the confirmation: attached up to 10 MB, as links beyond.
    const documents = await documentsForEmail(admin, responseId, "confirmation").catch(
      () => ({ attachments: [], links: [], ids: [] }) as DocumentDelivery,
    );
    // A code won always reaches the email, {{reward.code}} or not.
    const withCode = game?.reward?.code ? withReward(email, game.reward) : email;
    const withLink = options.editLink
      ? withEditLink(withCode, options.editLink)
      : withCode;
    const ok = await send({
      to,
      ...withDocumentLinks(withLink, documents.links),
      ...(documents.attachments.length ? { attachments: documents.attachments } : {}),
    });
    await admin
      .from("confirmation_email_log")
      .update({ status: ok ? "sent" : "failed", error: ok ? null : "send failed" })
      .eq("response_id", responseId);
    if (ok) await markEmailedToRespondent(admin, documents.ids);
    return ok ? { sent: true } : { sent: false, reason: "send_failed" };
  } catch {
    return { sent: false, reason: "send_failed" };
  }
}

/**
 * A document from the owner's template that was made after the
 * respondent's confirmation email went (bug list HF-101): sent to the
 * same address on its own, once. The ending page tells them it will be.
 * Nothing goes when the confirmation hasn't been sent (it will carry the
 * document), or when the confirmation couldn't go to them at all.
 */
export async function sendDocumentFollowUp(
  admin: Client,
  responseId: string,
  documentId: string,
  options: {
    send?: (message: {
      to: string;
      subject: string;
      html: string;
      text: string;
      fromName?: string;
      from?: string;
      attachments?: { filename: string; content: Uint8Array }[];
    }) => Promise<boolean>;
  } = {},
): Promise<{ sent: boolean; reason?: string }> {
  const { data: log } = await admin
    .from("confirmation_email_log")
    .select("status")
    .eq("response_id", responseId)
    .maybeSingle();
  if (log?.status !== "sent") return { sent: false, reason: "no_confirmation_yet" };

  const found = await confirmationRecipient(admin, responseId);
  if (!found.ok) return { sent: false, reason: found.reason };
  const { schema, workspaceId, entitlements, to } = found;

  // Claim it: a second run, or the confirmation itself, stops here.
  const { data: claimed } = await admin
    .from("generated_documents")
    .update({ respondent_emailed_at: new Date().toISOString() })
    .eq("id", documentId)
    .eq("response_id", responseId)
    .eq("status", "ready")
    .is("respondent_emailed_at", null)
    .select("*");
  if (!claimed?.length) return { sent: false, reason: "already_handled" };

  const routed = options.send ? null : routedSender(admin);
  const send =
    options.send ??
    (routed
      ? async (message: {
          to: string;
          subject: string;
          html: string;
          text: string;
          fromName?: string;
          from?: string;
          attachments?: { filename: string; content: Uint8Array }[];
        }) =>
          (
            await routed({
              ...message,
              to: [message.to],
              idempotencyKey: `document/${documentId}`,
              smtp: { workspaceId, label: emailLabel("confirmation", [message.to]) },
            })
          ).ok
      : null);
  const release = () =>
    admin
      .from("generated_documents")
      .update({ respondent_emailed_at: null })
      .eq("id", documentId);
  if (!send) {
    await release();
    return { sent: false, reason: "no_api_key" };
  }
  if (!(await takeQuota(admin, workspaceId, "emails", 1, { entitlements }))) {
    await release();
    return { sent: false, reason: "email_quota" };
  }

  const delivery = await deliverDocuments(admin, claimed);
  if (!delivery.ids.length) {
    await release();
    return { sent: false, reason: "missing_file" };
  }
  const { brand, fromName, from } = await workspaceEmailBrand(admin, workspaceId);
  const title = schema.meta.title || "Untitled form";
  const subject = "Your document is ready";
  const body = `Here's the document from your response to “${title}”. It wasn't ready when we sent your confirmation.`;
  const email = withDocumentLinks(
    {
      subject,
      html: renderEmailHtml({
        tag: "Your document",
        tagColor: "#e3eaf3",
        title: subject,
        body,
        fine: `You're getting this because you filled in “${title}”.`,
        sentTo: to,
        brand,
      }),
      text: [subject, "", body].join("\n"),
    },
    delivery.links,
  );
  const ok = await send({
    to,
    ...email,
    fromName,
    from,
    ...(delivery.attachments.length ? { attachments: delivery.attachments } : {}),
  });
  if (!ok) await release();
  return ok ? { sent: true } : { sent: false, reason: "send_failed" };
}
