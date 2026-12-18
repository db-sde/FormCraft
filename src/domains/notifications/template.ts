import { renderEmailHtml, type EmailBrand } from "./email-layout";

export type ResponseCompletedEmailInput = {
  formTitle: string;
  submittedAt: string;
  dashboardUrl: string;
  /** Where the owner turns these emails off (the form's Integrations). */
  settingsUrl?: string;
  /** The address it's sent to, shown in the footer. */
  recipient?: string;
  /** The workspace's email branding (Starter and up). */
  brand?: EmailBrand;
};

export type EmailContent = { subject: string; html: string; text: string };

/** The one notification Phase 1 sends: a completed-response alert to
 * the form's owner. Links to the dashboard rather than embedding raw
 * answers in the email body — see ARCHITECTURE.md/docs on not sending
 * sensitive respondent content into places outside the canonical
 * response store. Creator-supplied text (the form title) is escaped by
 * the layout, so it can't inject markup into the email. */
export function buildResponseCompletedEmail(
  input: ResponseCompletedEmailInput,
): EmailContent {
  const formTitle = input.formTitle || "Untitled form";
  // Sent from the server, which doesn't know the recipient's timezone —
  // label the zone explicitly rather than implying local time.
  const date = new Date(input.submittedAt);
  const received = `${date.toLocaleDateString("en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  })} · ${date.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  })} UTC`;

  const subject = `New response: ${formTitle}`;
  const body =
    "Someone just finished your form. We keep answers out of email, so open Haikuform to read them.";
  const fine =
    "You're getting this because you own this form. Change it in Integrations → Email notifications.";

  const html = renderEmailHtml({
    tag: "New response",
    tagColor: "#ddf0e3",
    title: "New response received",
    body,
    meta: [
      { label: "Form", value: formTitle },
      { label: "Received", value: received },
    ],
    button: { label: "View response", href: input.dashboardUrl },
    fine,
    sentTo: input.recipient,
    brand: input.brand,
    footerLink: input.settingsUrl
      ? { label: "Notification settings", href: input.settingsUrl }
      : undefined,
  });

  const text = [
    "Haikuform",
    "",
    "NEW RESPONSE RECEIVED",
    "",
    body,
    "",
    `Form:     ${formTitle}`,
    `Received: ${received}`,
    "",
    "View response:",
    input.dashboardUrl,
    "",
    "—",
    "You're getting this because you own this form.",
    ...(input.settingsUrl ? [`Change it: ${input.settingsUrl}`] : []),
  ].join("\n");

  return { subject, html, text };
}

export type OwnerEmailAnswer = { label: string; value: string; href?: string };

export type OwnerResponseEmailInput = {
  formTitle: string;
  submittedAt: string;
  responseUrl: string;
  /** Where the recipient manages these emails (Integrations → Email). */
  settingsUrl: string;
  recipient: string;
  /** The first answers; null for a confidential form (none in email). */
  answers: OwnerEmailAnswer[] | null;
  brand?: EmailBrand;
  /** Lead enrichment (P3 spec 59): "Brightloom Analytics · 51 to 200
   * people · Bengaluru", under the received line. */
  company?: string | null;
};

/**
 * The new-response email (OWNER-EMAILS.md §6): the form, when it came
 * in, the first answers as question and answer, a button to the full
 * response and a link to manage these emails. Files are links, never
 * attachments. A plain-text part that reads on a phone goes with it.
 */
export function buildOwnerResponseEmail(input: OwnerResponseEmailInput): EmailContent {
  const formTitle = input.formTitle || "Untitled form";
  const date = new Date(input.submittedAt);
  const received = `${date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  })}, ${date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  })} UTC`;
  const subject = cleanLine(`New response to ${formTitle}`);
  const answers = input.answers ?? [];
  const body =
    input.answers === null
      ? "Someone just finished your form. It's confidential, so the answers stay in Haikuform."
      : answers.length
        ? "Someone just finished your form. Here's how it starts:"
        : "Someone just finished your form.";
  const html = renderEmailHtml({
    tag: "New response",
    tagColor: "#ddf0e3",
    title: formTitle,
    body,
    meta: [
      { label: "Received", value: received },
      ...(input.company ? [{ label: "Company", value: input.company }] : []),
      ...answers.map((a) => ({ label: a.label, value: a.value, href: a.href })),
    ],
    button: { label: "View full response", href: input.responseUrl },
    fine: "You're getting this because you get new-response emails for this form.",
    sentTo: input.recipient,
    brand: input.brand,
    footerLink: { label: "Manage notification emails", href: input.settingsUrl },
  });
  const text = [
    `New response to ${formTitle}`,
    `Received ${received}`,
    ...(input.company ? [`Company: ${input.company}`] : []),
    "",
    body,
    ...answers.flatMap((a) => ["", a.label, a.href ? `${a.value} (${a.href})` : a.value]),
    "",
    "View full response:",
    input.responseUrl,
    "",
    "--",
    "You're getting this because you get new-response emails for this form.",
    `Manage notification emails: ${input.settingsUrl}`,
  ].join("\n");
  return { subject, html, text };
}

/** One line, no control characters: safe as a subject. */
function cleanLine(text: string): string {
  return text
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}
