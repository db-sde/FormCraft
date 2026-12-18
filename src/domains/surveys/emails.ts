import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { OutgoingEmail } from "@/domains/notifications/mailer";
import { getPublishedSchema } from "@/domains/forms/queries";
import { submitEncryption } from "@/domains/encryption/state";
import { cleanSubject } from "@/domains/notifications/mailer";
import {
  INMAIL_STYLE,
  inmailHtml,
  inmailQuestion,
  inmailText,
  type InmailQuestion,
} from "./inmail";
import {
  fillTemplate,
  messageHtml,
  messageText,
  type ContactValues,
  type SendEmail,
} from "./model";

/**
 * A survey invite or reminder (P3 spec 40, screen list-01's preview):
 * the owner's message with the contact's fields filled in, a button to
 * the personal link, and a footer with the owner's address and an
 * Unsubscribe link. Every email also carries List-Unsubscribe with
 * one-click (RFC 8058), and an open pixel (approximate).
 */

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export type SurveyLinks = {
  survey: string;
  unsubscribe: string;
  oneClick: string;
  pixel: string | null;
};

export function surveyEmail(input: {
  email: SendEmail;
  contact: ContactValues;
  subject: string;
  links: SurveyLinks;
  from: string;
  test?: boolean;
  /** The form's first question, when the send puts it in the email
   * (P3 spec 41) and the question can go there. */
  question?: InmailQuestion | null;
}): OutgoingEmail {
  const { email, contact, links } = input;
  const inmail =
    email.inmail.on && input.question
      ? {
          question: input.question,
          settings: email.inmail,
          fill: (text: string) => fillTemplate(text, contact),
          hrefFor: (i: number) =>
            `${links.survey}${links.survey.includes("?") ? "&" : "?"}a=${i}`,
          openHref: links.survey,
        }
      : null;
  const body = fillTemplate(email.message, contact);
  const subject = cleanSubject(
    `${input.test ? "[Test] " : ""}${fillTemplate(input.subject, contact)}`,
  );
  const button = fillTemplate(email.button, contact) || "Start the survey";
  const footer = [email.postalAddress.trim()].filter(Boolean).map(esc).join("");
  const content = inmail
    ? inmailHtml(inmail)
    : `<div style="font-size:15px;line-height:1.6">${messageHtml(body)}</div>
<p style="margin:22px 0 10px"><a href="${esc(links.survey)}" style="display:inline-block;background:#17181c;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:10px">${esc(button)}</a></p>
<p style="margin:0;font-size:12.5px;color:#6b6a66">This link is just for you. Please don't forward it.</p>`;
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">${inmail ? `<style>${INMAIL_STYLE}</style>` : ""}</head><body style="margin:0;background:#f6f4f1;padding:24px 12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#17181c">
<div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e6e3dd;border-radius:14px;padding:28px">
${content}
</div>
<p style="max-width:600px;margin:14px auto 0;text-align:center;font-size:12px;color:#8a8883">${footer ? `${footer} · ` : ""}<a href="${esc(links.unsubscribe)}" style="color:#8a8883">Unsubscribe</a></p>
${links.pixel ? `<img src="${esc(links.pixel)}" width="1" height="1" alt="" style="display:block;border:0;width:1px;height:1px">` : ""}
</body></html>`;
  const text = [
    ...(inmail
      ? [inmailText(inmail)]
      : [
          messageText(body),
          "",
          `${button}: ${links.survey}`,
          "This link is just for you. Please don't forward it.",
        ]),
    "",
    "--",
    ...(email.postalAddress.trim() ? [email.postalAddress.trim()] : []),
    `Unsubscribe: ${links.unsubscribe}`,
  ].join("\n");
  return {
    to: [contact.email],
    subject,
    html,
    text,
    from: input.from,
    ...(email.replyTo ? { replyTo: email.replyTo } : {}),
    headers: {
      "List-Unsubscribe": `<${links.oneClick}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

/** Survey emails' From: the owner's name at the sending subdomain
 * (SURVEY_EMAIL_FROM, e.g. surveys@mail.haikuform.com), or the agency's
 * verified domain under white-label. */
export function surveyFrom(fromName: string, whiteLabelFrom: string | null): string {
  const name = fromName.replace(/[<>"@,;\r\n]/g, "").trim();
  if (whiteLabelFrom) {
    const address = /<([^>]+)>/.exec(whiteLabelFrom)?.[1] ?? whiteLabelFrom;
    return name ? `${name} <${address}>` : address;
  }
  const base =
    process.env.SURVEY_EMAIL_FROM ??
    /<([^>]+)>/.exec(process.env.EMAIL_FROM ?? "")?.[1] ??
    process.env.EMAIL_FROM ??
    "surveys@haikuform.local";
  const address = /<([^>]+)>/.exec(base)?.[1] ?? base;
  return name ? `${name} <${address}>` : address;
}

/** The published form's first question for the email, when the send
 * puts it there and it can go (P3 spec 41); null otherwise, and the
 * email has the usual button. */
export async function questionFor(
  admin: SupabaseClient<Database>,
  formId: string,
  email: SendEmail,
): Promise<InmailQuestion | null> {
  if (!email.inmail.on) return null;
  const schema = await getPublishedSchema(admin, formId).catch(() => null);
  if (!schema) return null;
  // An encrypted first question gets the usual button (P3 spec 38).
  const encrypted = await submitEncryption(admin, formId, schema).catch(() => null);
  if (!encrypted) return null;
  const question = inmailQuestion(schema, encrypted.encryptedIds);
  return "reason" in question ? null : question;
}
