import type { OutgoingEmail } from "@/domains/notifications/mailer";
import { cleanSubject } from "@/domains/notifications/mailer";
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
}): OutgoingEmail {
  const { email, contact, links } = input;
  const body = fillTemplate(email.message, contact);
  const subject = cleanSubject(
    `${input.test ? "[Test] " : ""}${fillTemplate(input.subject, contact)}`,
  );
  const button = fillTemplate(email.button, contact) || "Start the survey";
  const footer = [email.postalAddress.trim()].filter(Boolean).map(esc).join("");
  const html = `<!doctype html><html><body style="margin:0;background:#f6f4f1;padding:24px 12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#17181c">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e6e3dd;border-radius:14px;padding:28px">
<div style="font-size:15px;line-height:1.6">${messageHtml(body)}</div>
<p style="margin:22px 0 10px"><a href="${esc(links.survey)}" style="display:inline-block;background:#17181c;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:10px">${esc(button)}</a></p>
<p style="margin:0;font-size:12.5px;color:#6b6a66">This link is just for you. Please don't forward it.</p>
</div>
<p style="max-width:560px;margin:14px auto 0;text-align:center;font-size:12px;color:#8a8883">${footer ? `${footer} · ` : ""}<a href="${esc(links.unsubscribe)}" style="color:#8a8883">Unsubscribe</a></p>
${links.pixel ? `<img src="${esc(links.pixel)}" width="1" height="1" alt="" style="display:block;border:0;width:1px;height:1px">` : ""}
</body></html>`;
  const text = [
    messageText(body),
    "",
    `${button}: ${links.survey}`,
    "This link is just for you. Please don't forward it.",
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
