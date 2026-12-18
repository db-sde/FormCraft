import { z } from "zod";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";

/**
 * The first question inside a survey email (P3 spec 41). Pure: the send
 * setup's preview, the test email and the real send all build the block
 * from these functions, so they always match.
 *
 * Every answer is a link carrying only its index (`?a=3`), never text.
 * Nothing is saved by opening a link: the form page saves the answer
 * with a POST once it's visible, so link scanners that open every link
 * in an email (Safe Links, Mimecast, Proofpoint) record nothing.
 */

export const INMAIL_UNSUPPORTED =
  "Your first question must be a star rating, an opinion scale of up to 11 points, or yes or no.";

export const INMAIL_ENCRYPTED =
  "Your first question is encrypted, so it's answered on the form, not in the email.";

export const DEFAULT_ABOVE = "Hi {{first_name|there}}, one quick question:";
export const DEFAULT_BELOW = "Tap an answer. It takes 30 seconds to finish.";

export const InmailSettings = z.object({
  on: z.boolean().default(false),
  above: z.string().max(200).default(DEFAULT_ABOVE),
  showDescription: z.boolean().default(false),
  below: z.string().max(200).default(DEFAULT_BELOW),
  /** An answer given only in the email is kept as a partial response. */
  countEmailOnly: z.boolean().default(true),
});
export type InmailSettings = z.infer<typeof InmailSettings>;

export function defaultInmail(): InmailSettings {
  return {
    on: false,
    above: DEFAULT_ABOVE,
    showDescription: false,
    below: DEFAULT_BELOW,
    countEmailOnly: true,
  };
}

export type InmailChoice = {
  /** What the box shows ("9", "★★★★", "Yes"). */
  label: string;
  /** The link's title and the banner's text ("9", "4 stars", "Yes"). */
  title: string;
  /** The stored answer. */
  answer: number | boolean;
};

export type InmailQuestion = {
  questionId: string;
  type: "opinion_scale" | "rating" | "yes_no";
  label: string;
  description: string | null;
  choices: InmailChoice[];
  /** A scale's end labels. */
  ends: { left: string | null; right: string | null };
};

const MAX_BOXES = 11;

/** The form's first question, after any welcome screen. */
export function firstQuestion(schema: FormSchemaV1): QuestionV1 | null {
  const ordered = [...schema.questions].sort((a, b) => a.order - b.order);
  return ordered.find((q) => q.type !== "welcome_screen") ?? null;
}

/** The first question as the email shows it, or why it can't. */
export function inmailQuestion(
  schema: FormSchemaV1,
  encryptedIds?: readonly string[],
): InmailQuestion | { reason: string } {
  const q = firstQuestion(schema);
  if (!q) return { reason: INMAIL_UNSUPPORTED };
  // Encrypted (P3 spec 38): only the respondent's browser may see it, so
  // it's answered on the form, never from an email link.
  if (encryptedIds?.includes(q.id)) return { reason: INMAIL_ENCRYPTED };
  const base = {
    questionId: q.id,
    label: q.label,
    description: q.description?.trim() || null,
    ends: { left: null, right: null },
  };
  if (q.type === "opinion_scale") {
    const { min, max } = q.settings;
    if (max - min + 1 > MAX_BOXES) return { reason: INMAIL_UNSUPPORTED };
    return {
      ...base,
      type: "opinion_scale",
      choices: Array.from({ length: max - min + 1 }, (_, i) => ({
        label: String(min + i),
        title: String(min + i),
        answer: min + i,
      })),
      ends: { left: q.settings.leftLabel ?? null, right: q.settings.rightLabel ?? null },
    };
  }
  if (q.type === "rating") {
    // Stars in an email: 5 at most, as the spec's table allows.
    if (q.settings.scale > 5) return { reason: INMAIL_UNSUPPORTED };
    return {
      ...base,
      type: "rating",
      choices: Array.from({ length: q.settings.scale }, (_, i) => ({
        label: "★".repeat(i + 1),
        title: i === 0 ? "1 star" : `${i + 1} stars`,
        answer: i + 1,
      })),
    };
  }
  if (q.type === "yes_no") {
    // A consent question is never ticked from an email.
    if (q.settings.consent) return { reason: INMAIL_UNSUPPORTED };
    const yes = q.settings.yesLabel?.trim() || "Yes";
    const no = q.settings.noLabel?.trim() || "No";
    return {
      ...base,
      type: "yes_no",
      choices: [
        { label: yes, title: yes, answer: true },
        { label: no, title: no, answer: false },
      ],
    };
  }
  return { reason: INMAIL_UNSUPPORTED };
}

export type InmailArrival =
  | { questionId: string; index: number; answer: number | boolean; shown: string }
  | { questionId: string; invalid: true };

/** What a tapped link's `?a=` means for the form as it is now: an
 * answer, or "choose again" when the option no longer exists. Null when
 * the form's first question can't take one. */
export function inmailArrival(
  schema: FormSchemaV1,
  raw: string | null | undefined,
  encryptedIds?: readonly string[],
): InmailArrival | null {
  if (raw === undefined || raw === null || raw === "") return null;
  const q = firstQuestion(schema);
  if (!q) return null;
  const shown = inmailQuestion(schema, encryptedIds);
  if ("reason" in shown) return { questionId: q.id, invalid: true };
  const index = /^\d{1,2}$/.test(raw) ? Number(raw) : -1;
  const choice = shown.choices[index];
  if (!choice) return { questionId: q.id, invalid: true };
  return { questionId: q.id, index, answer: choice.answer, shown: choice.title };
}

export function arrivalNotice(arrival: InmailArrival, firstName?: string | null) {
  if ("invalid" in arrival) return "Please choose again.";
  const name = firstName?.trim();
  return `Thanks${name ? `, ${name}` : ""}. We saved your answer: ${arrival.shown}`;
}

// ---- The email block ------------------------------------------------------

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const INK = "#17181c";
const MUTED = "#6b6a66";
const LINE = "#c9c5bd";

/** For the email's <head>: on a phone the 0 to 10 scale wraps into two
 * rows. Mail apps that ignore it keep one row. */
export const INMAIL_STYLE = `@media only screen and (max-width:480px){.hf-answers{width:100%!important}.hf-half{width:100%!important;float:none!important}.hf-half td.hf-box a{width:auto!important}}`;

function box(choice: InmailChoice, href: string, width: number) {
  return `<td class="hf-box" bgcolor="#ffffff" align="center" style="border:1px solid ${LINE};border-radius:8px;padding:0;mso-padding-alt:0"><a href="${esc(href)}" title="${esc(choice.title)}" style="display:block;width:${width}px;min-width:26px;height:44px;line-height:44px;text-align:center;color:${INK};text-decoration:none;font-weight:600;font-size:16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif">${esc(choice.label)}</a></td>`;
}

const gap = `<td style="width:6px;font-size:0;line-height:0">&nbsp;</td>`;

function row(choices: { choice: InmailChoice; href: string }[], width: number) {
  return choices.map((c, i) => `${i ? gap : ""}${box(c.choice, c.href, width)}`).join("");
}

function answersHtml(q: InmailQuestion, hrefFor: (index: number) => string): string {
  const all = q.choices.map((choice, i) => ({ choice, href: hrefFor(i) }));
  if (q.type === "yes_no") {
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${all
      .map((c, i) => `${i ? gap : ""}${box(c.choice, c.href, 110)}`)
      .join("")}</tr></table>`;
  }
  if (all.length <= 6) {
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${row(all, q.type === "rating" ? 84 : 44)}</tr></table>`;
  }
  // Two halves side by side; stacked on a phone by INMAIL_STYLE.
  const cut = Math.ceil(all.length / 2);
  const half = (part: typeof all, last: boolean) =>
    `<table role="presentation" class="hf-half" align="left" cellpadding="0" cellspacing="0" border="0" style="margin:0 ${last ? 0 : 6}px 6px 0"><tr>${row(part, 38)}</tr></table>`;
  return `<!--[if mso]><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->${half(all.slice(0, cut), false)}<!--[if mso]></td><td><![endif]-->${half(all.slice(cut), true)}<!--[if mso]></td></tr></table><![endif]--><div style="clear:both;font-size:0;line-height:0">&nbsp;</div>`;
}

export type InmailBlockInput = {
  question: InmailQuestion;
  settings: Pick<InmailSettings, "above" | "below" | "showDescription">;
  /** The settings' text with the contact's fields filled in. */
  fill: (text: string) => string;
  hrefFor: (index: number) => string;
  openHref: string;
};

/** The block's HTML: tables and inline styles only, at most 600 px. */
export function inmailHtml(input: InmailBlockInput): string {
  const { question: q, settings } = input;
  const above = input.fill(settings.above).trim();
  const below = input.fill(settings.below).trim();
  // The end labels sit under the boxes: both in one table that's as
  // wide as the boxes.
  const ends =
    q.type === "opinion_scale" && (q.ends.left || q.ends.right)
      ? `<tr><td style="padding:6px 0 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="left" style="font-size:12px;color:${MUTED}">${esc(q.ends.left ?? "")}</td><td align="right" style="font-size:12px;color:${MUTED}">${esc(q.ends.right ?? "")}</td></tr></table></td></tr>`
      : "";
  const answers = `<table role="presentation" class="hf-answers" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding:0">${answersHtml(q, input.hrefFor)}</td></tr>${ends}</table>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:${INK}">
${above ? `<tr><td style="font-size:15px;line-height:1.6;padding:0 0 12px">${esc(above)}</td></tr>` : ""}
<tr><td style="font-size:18px;line-height:1.4;font-weight:600;padding:0 0 ${settings.showDescription && q.description ? 4 : 14}px">${esc(q.label)}</td></tr>
${settings.showDescription && q.description ? `<tr><td style="font-size:14px;line-height:1.5;color:${MUTED};padding:0 0 14px">${esc(q.description)}</td></tr>` : ""}
<tr><td style="padding:0">${answers}</td></tr>
${below ? `<tr><td style="font-size:14px;line-height:1.5;color:${MUTED};padding:16px 0 0">${esc(below)}</td></tr>` : ""}
<tr><td style="font-size:14px;padding:12px 0 0"><a href="${esc(input.openHref)}" style="color:${INK}">Or open the survey</a></td></tr>
</table>`;
}

/** The text part: each answer as its own link. */
export function inmailText(input: InmailBlockInput): string {
  const { question: q, settings } = input;
  const lines = [
    input.fill(settings.above).trim(),
    q.label,
    ...(settings.showDescription && q.description ? [q.description] : []),
    "",
    ...q.choices.map((c, i) => `${c.title}: ${input.hrefFor(i)}`),
    "",
    input.fill(settings.below).trim(),
    `Or open the survey: ${input.openHref}`,
  ];
  return lines.filter((l, i) => l !== "" || i > 0).join("\n");
}

// ---- Copy HTML for the owner's own email tool -----------------------------

export const EMAIL_TOOLS = [
  { id: "mailchimp", label: "Mailchimp", tag: "*|EMAIL|*" },
  { id: "brevo", label: "Brevo", tag: "{{ contact.EMAIL }}" },
  { id: "hubspot", label: "HubSpot", tag: "{{ contact.email }}" },
  { id: "klaviyo", label: "Klaviyo", tag: "{{ email }}" },
  { id: "activecampaign", label: "ActiveCampaign", tag: "%EMAIL%" },
  { id: "other", label: "Other", tag: "" },
] as const;
export type EmailTool = (typeof EMAIL_TOOLS)[number]["id"];

export function mergeTag(tool: EmailTool, custom: string): string {
  if (tool === "other") return custom.trim().slice(0, 60);
  return EMAIL_TOOLS.find((t) => t.id === tool)!.tag;
}

/** The form's normal link with the answer (and the person's email as a
 * merge tag the tool fills in). The tag isn't URL-encoded: the tool
 * replaces it before the email goes. */
export function copiedHref(formUrl: string, index: number, tag: string | null) {
  return `${formUrl}?a=${index}${tag ? `&email=${tag}` : ""}`;
}

/** The block to paste into Mailchimp, Brevo and the like. No personal
 * token: answers come in as normal responses. */
export function copyHtml(input: {
  question: InmailQuestion;
  settings: Pick<InmailSettings, "above" | "below" | "showDescription">;
  formUrl: string;
  tag: string | null;
}): string {
  return inmailHtml({
    question: input.question,
    settings: input.settings,
    // No contact here: a {{field}} keeps its fallback, or goes.
    fill: (text) =>
      text.replace(/\{\{\s*[a-z0-9_]+\s*(?:\|([^}]*))?\}\}/gi, (_m, fb?: string) =>
        (fb ?? "").trim(),
      ),
    hrefFor: (i) => copiedHref(input.formUrl, i, input.tag),
    openHref: `${input.formUrl}${input.tag ? `?email=${input.tag}` : ""}`,
  }).concat(`\n<style>${INMAIL_STYLE}</style>`);
}
