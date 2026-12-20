import { z } from "zod";
import { defaultInmail, InmailSettings } from "./inmail";

/**
 * Survey sends to contact lists (P3 spec 40): the rules both the browser
 * and the server use. Browser-safe: no server imports.
 */

export const MAX_CSV_BYTES = 10 * 1024 * 1024;
export const MAX_CSV_ROWS = 50_000;
export const MAX_CUSTOM_FIELDS = 20;
/** An agency's daily cap across all its client workspaces. */
export const AGENCY_DAILY_CAP = 20_000;
/** Personal links close this long after the invite went. */
export const LINK_DAYS = 30;
/** Contacts and recipients shown per page. */
export const CONTACTS_PAGE_SIZE = 50;
export const BATCH_SIZE = 100;
/** Retries after a provider's 429 or 5xx, in minutes. */
export const RETRY_MINUTES = [1, 5, 30] as const;
export const TEST_SENDS_PER_HOUR = 10;
export const IMPORTS_PER_HOUR = 20;
export const MANUAL_REMINDER_EVERY_MS = 24 * 60 * 60_000;
/** A send checks its bounces and complaints after this many emails. */
export const AUTO_PAUSE_AFTER = 200;
export const BOUNCE_LIMIT = 0.05;
export const COMPLAINT_LIMIT = 0.003;
/** Automatic pauses in 30 days that stop a workspace's sending. */
export const AUTO_PAUSES_TO_STOP = 3;
export const MIN_SCHEDULE_AHEAD_MS = 10 * 60_000;
export const MAX_REMINDERS = 2;

export const DEFAULT_SUBJECT = "We'd like your feedback";
export const DEFAULT_MESSAGE =
  "Hi {{first_name}},\n\nWe'd love to hear what you think. It takes a couple of minutes.";
export const DEFAULT_BUTTON = "Start the survey";
export const DEFAULT_REMINDER_SUBJECT = "Still time to tell us what you think";
export const DEFAULT_WINDOW = { start: 9 * 60, end: 19 * 60 } as const;

export const STOPPED_MESSAGE =
  "Sending is stopped for this workspace after three automatic pauses in 30 days. Contact support to have it reviewed.";

const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;

/** A contact's address: trimmed, lower-cased and format-checked. */
export function cleanEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  return email.length <= 254 && EMAIL.test(email) ? email : null;
}

// ---- Contacts from a CSV ---------------------------------------------------

export type ContactRow = {
  email: string;
  first_name?: string;
  last_name?: string;
  fields: Record<string, string>;
};

/** Which column fills what: Email, First name, Last name, or a custom
 * field by name. Indexes are the file's columns. */
export const CsvMapping = z
  .object({
    email: z.number().int().min(0),
    firstName: z.number().int().min(0).nullable().optional(),
    lastName: z.number().int().min(0).nullable().optional(),
    fields: z
      .array(
        z.object({
          column: z.number().int().min(0),
          name: z
            .string()
            .trim()
            .min(1)
            .max(40)
            .regex(/^[A-Za-z][A-Za-z0-9_ ]*$/),
        }),
      )
      .max(MAX_CUSTOM_FIELDS),
  })
  .strict();
export type CsvMapping = z.infer<typeof CsvMapping>;

/** A custom field's key, as `{{key}}` in a subject or message. */
export function fieldKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
}

/** UTF-8 or UTF-16 (with its byte-order mark), as text. */
export function decodeCsv(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe)
    return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff)
    return new TextDecoder("utf-16be").decode(bytes);
  return new TextDecoder("utf-8").decode(bytes);
}

/** RFC 4180 rows: quoted cells, doubled quotes, any line ending. */
export function csvTable(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const body = text.replace(/^﻿/, "");
  // Tab-separated when the first line has tabs and no commas (UTF-16
  // exports from Excel are usually tab-separated).
  const nl = body.search(/\r|\n/);
  const firstLine = nl === -1 ? body : body.slice(0, nl);
  const sep = firstLine.includes("\t") && !firstLine.includes(",") ? "\t" : ",";
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (quoted) {
      if (ch === '"') {
        if (body[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && body[i + 1] === "\n") i += 1;
      row.push(cell);
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    if (row.some((c) => c.trim() !== "")) rows.push(row);
  }
  return rows;
}

/** A column that looks like it holds emails, first names or last names. */
export function guessMapping(header: string[]): {
  email: number | null;
  firstName: number | null;
  lastName: number | null;
} {
  const find = (re: RegExp) => {
    const i = header.findIndex((h) => re.test(h.trim()));
    return i >= 0 ? i : null;
  };
  return {
    email: find(/^e-?mail( address)?$/i) ?? find(/mail/i),
    firstName: find(/^first[ _-]?name$|^given[ _-]?name$|^first$/i) ?? find(/^name$/i),
    lastName: find(/^last[ _-]?name$|^surname$|^family[ _-]?name$|^last$/i),
  };
}

export type SkippedRow =
  | { row: number; reason: "email" | "missing" }
  | { row: number; reason: "duplicate"; sameAs: number };

/** Rows (the first is the header) as contacts. Rows are numbered from 1
 * under the header (HF-109). Missing and bad addresses are skipped and
 * named; a repeated address is merged into its first row and named. */
export function contactsFromTable(
  table: string[][],
  mapping: CsvMapping,
): { rows: ContactRow[]; skipped: SkippedRow[] } {
  const rows: ContactRow[] = [];
  const skipped: SkippedRow[] = [];
  const seen = new Map<string, number>();
  const cell = (r: string[], i: number | null | undefined) =>
    i === null || i === undefined
      ? undefined
      : (r[i] ?? "").trim().slice(0, 500) || undefined;
  table.slice(1).forEach((r, index) => {
    const number = index + 1;
    if (!(r[mapping.email] ?? "").trim())
      return skipped.push({ row: number, reason: "missing" });
    const email = cleanEmail(r[mapping.email]);
    if (!email) return skipped.push({ row: number, reason: "email" });
    // Duplicates merge into one contact: the first row wins here, and
    // the database fills any empty fields from what it already has.
    const first = seen.get(email);
    if (first !== undefined)
      return skipped.push({ row: number, reason: "duplicate", sameAs: first });
    seen.set(email, number);
    const fields: Record<string, string> = {};
    for (const f of mapping.fields) {
      const value = cell(r, f.column);
      if (value !== undefined) fields[fieldKey(f.name)] = value;
    }
    rows.push({
      email,
      first_name: cell(r, mapping.firstName)?.slice(0, 100),
      last_name: cell(r, mapping.lastName)?.slice(0, 100),
      fields,
    });
  });
  return { rows, skipped };
}

const count = (n: number) => n.toLocaleString("en-US");

function rowList(rows: number[]): string {
  const shown = rows.slice(0, 10).map(count).join(", ");
  return rows.length > 10 ? `${shown} and ${count(rows.length - 10)} more` : shown;
}

/**
 * "1,240 added, 3 skipped: not an email address (rows 17, 139, 976).
 * Row 8 has the same email as row 2, so they're merged." Rows count
 * from 1 under the header (HF-109).
 */
export function importReport(added: number, skipped: SkippedRow[], already = 0): string {
  const rowsOf = (reason: SkippedRow["reason"]) =>
    skipped.filter((s) => s.reason === reason).map((s) => s.row);
  const missing = rowsOf("missing");
  const bad = rowsOf("email");
  const reasons = [
    missing.length > 0 &&
      `missing email (row${missing.length === 1 ? "" : "s"} ${rowList(missing)})`,
    bad.length > 0 &&
      `not an email address (row${bad.length === 1 ? "" : "s"} ${rowList(bad)})`,
  ].filter(Boolean);
  let text = `${count(added)} added`;
  if (already > 0) text += `, ${count(already)} already on the list`;
  if (reasons.length > 0)
    text += `, ${count(missing.length + bad.length)} skipped: ${reasons.join(", ")}`;
  text += ".";
  const merged = skipped.flatMap((s) => (s.reason === "duplicate" ? [s] : []));
  for (const m of merged.slice(0, 5))
    text += ` Row ${count(m.row)} has the same email as row ${count(m.sameAs)}, so they're merged.`;
  if (merged.length > 5)
    text += ` ${count(merged.length - 5)} more rows repeat an email and are merged.`;
  return text;
}

// ---- A send's settings -----------------------------------------------------

export const CONTACT_FIELDS = ["email", "first_name", "last_name"] as const;

export const PrefillRule = z.object({
  /** "email", "first_name", "last_name" or a custom field's key. */
  field: z
    .string()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9_]+$/),
  target: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("hidden"), name: z.string().min(1).max(64) }),
    z.object({
      kind: z.literal("question"),
      id: z.string().min(1).max(64),
      locked: z.boolean().default(false),
      /** One part of a contact question (HF-109). Never locked: the
       * person fills in the other parts. */
      part: z.enum(["name", "email", "phone", "company"]).optional(),
    }),
  ]),
});
export type PrefillRule = z.infer<typeof PrefillRule>;

export const Reminder = z.object({
  days: z.number().int().min(1).max(14),
  subject: z.string().trim().min(1).max(120),
});
export type Reminder = z.infer<typeof Reminder>;

export const SendEmail = z.object({
  fromName: z.string().trim().min(1, "Enter a From name.").max(60),
  replyTo: z.string().trim().toLowerCase().max(254),
  subject: z.string().trim().min(1, "Enter a subject.").max(120),
  message: z.string().max(5000),
  button: z.string().trim().min(1).max(40).default(DEFAULT_BUTTON),
  /** Shown in the footer, when the owner adds one. */
  postalAddress: z.string().trim().max(200).default(""),
  prefill: z
    .array(PrefillRule)
    .max(MAX_CUSTOM_FIELDS + 3)
    .default([]),
  reminders: z
    .array(Reminder)
    .max(MAX_REMINDERS)
    .default([])
    .refine(
      (r) => r.every((x, i) => i === 0 || x.days > r[i - 1]!.days),
      "Reminder 2 must come after reminder 1.",
    ),
  /** The first question inside the email (P3 spec 41). */
  inmail: InmailSettings.default(defaultInmail()),
});
export type SendEmail = z.infer<typeof SendEmail>;

export function defaultEmail(workspaceName: string, ownerEmail: string): SendEmail {
  return {
    fromName: workspaceName.slice(0, 60),
    replyTo: ownerEmail,
    subject: DEFAULT_SUBJECT,
    message: DEFAULT_MESSAGE,
    button: DEFAULT_BUTTON,
    postalAddress: "",
    prefill: [
      { field: "email", target: { kind: "hidden", name: "email" } },
      { field: "first_name", target: { kind: "hidden", name: "name" } },
    ],
    reminders: [{ days: 2, subject: DEFAULT_REMINDER_SUBJECT }],
    inmail: defaultInmail(),
  };
}

export type ContactValues = {
  email: string;
  first_name?: string | null;
  last_name?: string | null;
  fields?: Record<string, unknown> | null;
};

/** A contact's value for a field key, as text. */
export function contactValue(contact: ContactValues, key: string): string {
  if (key === "email") return contact.email;
  if (key === "first_name") return contact.first_name ?? "";
  if (key === "last_name") return contact.last_name ?? "";
  const v = contact.fields?.[key];
  return typeof v === "string" || typeof v === "number" ? String(v) : "";
}

/** `{{first_name}}` and other fields, with `{{first_name|there}}` for a
 * fallback. Unknown fields become empty. */
export function fillTemplate(text: string, contact: ContactValues): string {
  return text.replace(
    /\{\{\s*([a-z0-9_]+)\s*(?:\|([^}]*))?\}\}/gi,
    (_, key: string, alt?: string) => {
      const value = contactValue(contact, key.toLowerCase());
      return value || (alt ?? "").trim();
    },
  );
}

const escapeHtml = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** The message's light formatting: **bold**, [text](https://link) and
 * line breaks. Everything else is text. */
export function messageHtml(text: string): string {
  return escapeHtml(text)
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(
      /\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]{1,500})\)/g,
      (_, label: string, url: string) => `<a href="${url}">${label}</a>`,
    )
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px">${p.replace(/\n/g, "<br>")}</p>`)
    .join("");
}

/** The same message as plain text: links as "text (link)". */
export function messageText(text: string): string {
  return text
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]{1,500})\)/g, "$1 ($2)");
}

// ---- Time zones, windows and daily caps ----------------------------------

export function validTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || tz.length > 64 || !tz) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** The local date (YYYY-MM-DD) and minutes after midnight in a zone. */
export function localParts(
  instant: number,
  timeZone: string,
): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: validTimeZone(timeZone) ? timeZone : "UTC",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(instant);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

function offsetMinutes(timeZone: string, instant: number): number {
  const p = localParts(instant, timeZone);
  const [y, m, d] = p.date.split("-").map(Number);
  const asUtc = Date.UTC(y!, m! - 1, d!, 0, p.minutes);
  return Math.round((asUtc - Math.floor(instant / 60_000) * 60_000) / 60_000);
}

/** The instant a local date and time is in a zone. */
export function zonedInstant(date: string, minutes: number, timeZone: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const wall = Date.UTC(y!, m! - 1, d!, 0, minutes);
  const zone = validTimeZone(timeZone) ? timeZone : "UTC";
  let guess = wall - offsetMinutes(zone, wall) * 60_000;
  guess = wall - offsetMinutes(zone, guess) * 60_000;
  return guess;
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10);
}

/** Reminders go until the last invite's link closes: LINK_DAYS after
 * the send finished, or when its wave closes (P3 spec 42). */
export function remindersUntil(
  send: { links_close_at: string | null },
  finishedAt: number,
): string {
  if (send.links_close_at) return new Date(Date.parse(send.links_close_at)).toISOString();
  return new Date(finishedAt + (LINK_DAYS + 1) * 86_400_000).toISOString();
}

export function inWindow(
  instant: number,
  timeZone: string,
  window: { start: number; end: number },
): boolean {
  const { minutes } = localParts(instant, timeZone);
  return minutes >= window.start && minutes < window.end;
}

/** When the window next opens (now, if it's open). */
export function nextWindowOpen(
  instant: number,
  timeZone: string,
  window: { start: number; end: number },
): number {
  const { date, minutes } = localParts(instant, timeZone);
  if (minutes < window.start) return zonedInstant(date, window.start, timeZone);
  if (minutes < window.end) return instant;
  return zonedInstant(addDays(date, 1), window.start, timeZone);
}

export const dayLabel = (date: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));

export const clockLabel = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/**
 * How a send of `total` emails spreads over days under a daily cap:
 * what's left of the first day, then a full cap each day after, inside
 * the sending window. A null cap sends everything the first day.
 */
export function spreadOverDays(input: {
  total: number;
  start: number;
  timeZone: string;
  window: { start: number; end: number };
  cap: number | null;
  usedOnStartDay: number;
}): { date: string; count: number }[] {
  const first = nextWindowOpen(input.start, input.timeZone, input.window);
  let date = localParts(first, input.timeZone).date;
  const startDate = localParts(input.start, input.timeZone).date;
  let left = input.total;
  const days: { date: string; count: number }[] = [];
  let room =
    input.cap === null
      ? left
      : Math.max(0, input.cap - (date === startDate ? input.usedOnStartDay : 0));
  while (left > 0 && days.length < 400) {
    const n = Math.min(left, room);
    if (n > 0) days.push({ date, count: n });
    left -= n;
    date = addDays(date, 1);
    room = input.cap ?? left;
  }
  return days;
}

/** "Your plan sends up to 1,000 a day. 1,000 go on 16 Dec and 226 on 17
 * Dec from 9:00 AM." Null when it all goes on one day. */
export function spreadMessage(
  days: { date: string; count: number }[],
  cap: number | null,
  window: { start: number },
): string | null {
  if (days.length <= 1 || cap === null) return null;
  const parts = days.map(
    (d, i) => `${count(d.count)}${i === 0 ? " go" : ""} on ${dayLabel(d.date)}`,
  );
  const list =
    parts.length === 2
      ? `${parts[0]} and ${parts[1]}`
      : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return `Your plan sends up to ${count(cap)} a day. ${list} from ${clockLabel(window.start)}.`;
}

// ---- Status --------------------------------------------------------------

export const RECIPIENT_STATUSES = [
  "queued",
  "sent",
  "opened",
  "started",
  "completed",
  "bounced",
  "unsubscribed",
  "skipped",
  "failed",
] as const;
export type RecipientStatus = (typeof RECIPIENT_STATUSES)[number];

export const STATUS_LABEL: Record<RecipientStatus, string> = {
  queued: "Queued",
  sent: "Sent",
  opened: "Opened",
  started: "Started",
  completed: "Completed",
  bounced: "Bounced",
  unsubscribed: "Unsubscribed",
  skipped: "Skipped",
  failed: "Failed",
};

export const SEND_STATUSES = [
  "draft",
  "scheduled",
  "sending",
  "paused",
  "sent",
  "cancelled",
] as const;
export type SendStatus = (typeof SEND_STATUSES)[number];

export const SEND_STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  sending: "Sending",
  paused: "Paused",
  sent: "Sent",
  cancelled: "Cancelled",
};

/** Why a contact was skipped, in words. */
export function skipReasonText(code: string | null, at?: string | null): string {
  const when = at
    ? ` on ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(at))}`
    : "";
  switch (code) {
    case "unsubscribed":
      return `Unsubscribed${when}`;
    case "bounced":
      return `Bounced before${when}`;
    case "complained":
      return `Marked an email as spam${when}`;
    case "suppressed":
      return "This address can't get emails from Haikuform";
    case "cancelled":
      return "Cancelled before sending";
    // Recurring surveys (P3 spec 42).
    case "next_wave":
      return "The next wave started first";
    default: {
      const answered = code
        ? /^answered:(\d{4})-(\d{2})-(\d{2}):(\d*)$/.exec(code)
        : null;
      if (answered) {
        const [, , m, d, wave] = answered;
        const month = new Intl.DateTimeFormat("en-GB", {
          month: "short",
          timeZone: "UTC",
        }).format(new Date(Date.UTC(2000, Number(m) - 1, 1)));
        return `Answered on ${Number(d)} ${month}${wave ? ` (wave ${wave})` : ""}`;
      }
      return code ?? "Skipped";
    }
  }
}

/** Completed ÷ sent, as a whole percentage. */
export function responseRate(completed: number, sent: number): number {
  return sent > 0 ? Math.round((completed / sent) * 100) : 0;
}

/** "1,226 will get it. 14 skipped: 11 unsubscribed, 3 bounced before." */
export function audienceLine(a: {
  reach: number;
  unsubscribed: number;
  bounced: number;
  complained: number;
  suppressed: number;
}): string {
  const reasons = [
    a.unsubscribed && `${count(a.unsubscribed)} unsubscribed`,
    a.bounced && `${count(a.bounced)} bounced before`,
    a.complained && `${count(a.complained)} marked an email as spam`,
    a.suppressed && `${count(a.suppressed)} can't get emails from Haikuform`,
  ].filter(Boolean) as string[];
  const skipped = a.unsubscribed + a.bounced + a.complained + a.suppressed;
  const reach = `${count(a.reach)} will get it.`;
  return skipped ? `${reach} ${count(skipped)} skipped: ${reasons.join(", ")}.` : reach;
}

export const formatCount = count;
