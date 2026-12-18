import { cleanAddress } from "@/domains/notifications/mailer";
import { HONEYPOT_FIELD } from "./fields";

/**
 * The marketing website's forms (website/, owner 18 Dec 2026): what each
 * one posts, how it's checked, and where the visitor lands after. The
 * pages are static HTML, so the forms post ordinary form data and the
 * route answers with a redirect to one of the site's /sent pages
 * (website/src/pages_app.py).
 */
export const SITE_FORM_KINDS = [
  "newsletter",
  "contact",
  "support",
  "report_abuse",
  "feature_request",
] as const;
export type SiteFormKind = (typeof SITE_FORM_KINDS)[number];

/** The /sent page for each outcome. */
export const SENT_PAGE = {
  newsletter: "/sent/newsletter",
  contact: "/sent/message",
  support: "/sent/message",
  report_abuse: "/sent/report",
  feature_request: "/sent/idea",
  invalid: "/sent/error",
  busy: "/sent/busy",
} as const;

export type SiteSubmission = {
  kind: SiteFormKind;
  email: string | null;
  fields: Record<string, string>;
};

export type ParsedSiteForm =
  | { ok: true; submission: SiteSubmission }
  /** A bot filled in the hidden field: answer as if it worked, keep nothing. */
  | { ok: false; reason: "bot" }
  | { ok: false; reason: "invalid" };

type FieldRule = { name: string; required: boolean; max: number; url?: boolean };

/** Each form's fields besides the email (website/src/pages_*.py). */
const FIELDS: Record<
  SiteFormKind,
  { email: "required" | "optional"; fields: FieldRule[] }
> = {
  newsletter: { email: "required", fields: [] },
  contact: {
    email: "required",
    fields: [
      { name: "topic", required: false, max: 80 },
      { name: "message", required: true, max: 5000 },
    ],
  },
  support: {
    email: "required",
    fields: [
      { name: "topic", required: true, max: 80 },
      { name: "form_url", required: false, max: 500, url: true },
      { name: "message", required: true, max: 5000 },
    ],
  },
  report_abuse: {
    email: "optional",
    fields: [
      { name: "form_url", required: true, max: 500, url: true },
      { name: "reason", required: true, max: 120 },
      { name: "details", required: false, max: 5000 },
    ],
  },
  feature_request: {
    email: "optional",
    fields: [
      { name: "idea", required: true, max: 3000 },
      { name: "why", required: false, max: 3000 },
    ],
  },
};

const text = (value: FormDataEntryValue | null): string =>
  typeof value === "string"
    ? value
        .replace(/\r\n?/g, "\n")
        .replace(/\u0000/g, "")
        .trim()
    : "";

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

/** Checks one post. Nothing is trimmed silently: an over-long field is
 * refused, so what's saved is what the visitor wrote. */
export function parseSiteForm(kind: SiteFormKind, form: FormData): ParsedSiteForm {
  if (text(form.get(HONEYPOT_FIELD))) return { ok: false, reason: "bot" };
  const spec = FIELDS[kind];
  const rawEmail = text(form.get("email"));
  const email = rawEmail ? cleanAddress(rawEmail.toLowerCase()) : null;
  if (rawEmail && (!email || email.length > 254)) return { ok: false, reason: "invalid" };
  if (spec.email === "required" && !email) return { ok: false, reason: "invalid" };
  const fields: Record<string, string> = {};
  for (const rule of spec.fields) {
    const value = text(form.get(rule.name));
    if (!value) {
      if (rule.required) return { ok: false, reason: "invalid" };
      continue;
    }
    if (value.length > rule.max) return { ok: false, reason: "invalid" };
    if (rule.url && !isHttpUrl(value)) return { ok: false, reason: "invalid" };
    fields[rule.name] = value;
  }
  return { ok: true, submission: { kind, email, fields } };
}

const LABEL: Record<SiteFormKind, string> = {
  newsletter: "Newsletter",
  contact: "Contact",
  support: "Support",
  report_abuse: "Abuse report",
  feature_request: "Suggestion",
};

const FIELD_LABEL: Record<string, string> = {
  topic: "Topic",
  message: "Message",
  form_url: "Form",
  reason: "Reason",
  details: "Details",
  idea: "Idea",
  why: "Why",
};

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The email to the team about one submission (not for newsletter). */
export function teamEmail(s: SiteSubmission): {
  subject: string;
  text: string;
  html: string;
} {
  const about = s.fields.topic ?? s.fields.reason ?? null;
  const from = s.email ?? "no email given";
  const subject = `[Website] ${LABEL[s.kind]}${about ? `: ${about}` : ""} (${from})`
    .replace(/[\r\n]+/g, " ")
    .slice(0, 200);
  const rows: [string, string][] = [
    ["From", from],
    ...Object.entries(s.fields).map(([k, v]): [string, string] => [
      FIELD_LABEL[k] ?? k,
      v,
    ]),
  ];
  const text = [
    `${LABEL[s.kind]} from the website.`,
    "",
    ...rows.map(([k, v]) => `${k}: ${v}`),
    "",
    s.email ? "Reply to this email to answer them." : "They left no email address.",
    "Mark it handled in the staff portal: Website inbox.",
  ].join("\n");
  const html = [
    `<p>${escapeHtml(LABEL[s.kind])} from the website.</p>`,
    '<table cellpadding="6" style="border-collapse:collapse">',
    ...rows.map(
      ([k, v]) =>
        `<tr><th align="left" valign="top">${escapeHtml(k)}</th><td style="white-space:pre-wrap">${escapeHtml(v)}</td></tr>`,
    ),
    "</table>",
    `<p>${s.email ? "Reply to this email to answer them." : "They left no email address."} Mark it handled in the staff portal: Website inbox.</p>`,
  ].join("\n");
  return { subject, text, html };
}
