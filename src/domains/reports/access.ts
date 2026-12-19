import "server-only";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { signingKey } from "@/lib/crypto/keys";
import { verifyPassword } from "@/domains/forms/access";
import { hitRateLimit, rateLimitSpent } from "@/domains/abuse/shared-rate-limit";
import {
  cleanAddress,
  cleanSubject,
  defaultSender,
  type Send,
} from "@/domains/notifications/mailer";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { takeQuota } from "@/domains/billing/quotas";
import type { ReportRow } from "./load";

/**
 * Who may open a report (P2 spec 9). "Anyone with the link" needs
 * nothing. A password sets a signed cookie for 7 days; an email on the
 * owner's list gets a 6-digit code (10 minutes) and a cookie for 30 days.
 * Each cookie is an expiry and an HMAC over the report, the expiry and
 * what it proves (the current password hash, or the address), so a new
 * password ends every earlier cookie, and an address taken off the list
 * stops working at the next visit.
 */

type Admin = SupabaseClient<Database>;

export const PASSWORD_DAYS = 7;
export const EMAIL_DAYS = 30;
export const WRONG_PASSWORDS_PER_HOUR = 10;
export const CODE_TTL_MS = 10 * 60 * 1000;
export const CODE_ATTEMPTS = 5;
export const CODE_SENDS_PER_HOUR = 5;
export const RESEND_AFTER_MS = 30 * 1000;
const HOUR = 3600 * 1000;

export function accessCookieName(reportId: string): string {
  return `hk_report_${reportId.replace(/-/g, "")}`;
}

function sign(parts: string[], secret?: string): string {
  return createHmac("sha256", signingKey("report-access", secret))
    .update(parts.join("\u0000"))
    .digest("base64url");
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** The cookie value after a right password. */
export function passwordCookie(
  report: Pick<ReportRow, "id" | "password_hash">,
  now = Date.now(),
  secret?: string,
): { value: string; maxAge: number } {
  const exp = Math.floor(now / 1000) + PASSWORD_DAYS * 86400;
  const sig = sign(["pw", report.id, String(exp), report.password_hash ?? ""], secret);
  return { value: `p.${exp}.${sig}`, maxAge: PASSWORD_DAYS * 86400 };
}

/** The cookie value after a right code. */
export function emailCookie(
  report: Pick<ReportRow, "id">,
  email: string,
  now = Date.now(),
  secret?: string,
): { value: string; maxAge: number } {
  const exp = Math.floor(now / 1000) + EMAIL_DAYS * 86400;
  const who = Buffer.from(email).toString("base64url");
  const sig = sign(["em", report.id, String(exp), email], secret);
  return { value: `e.${exp}.${who}.${sig}`, maxAge: EMAIL_DAYS * 86400 };
}

/** Whether this visitor may see the report. */
export function hasAccess(
  report: Pick<ReportRow, "id" | "access" | "password_hash" | "allowed_emails">,
  cookie: string | undefined,
  now = Date.now(),
  secret?: string,
): boolean {
  if (report.access === "link") return true;
  if (!cookie) return false;
  const parts = cookie.split(".");
  const exp = Number(parts[1]);
  if (!Number.isInteger(exp) || exp * 1000 <= now) return false;
  if (report.access === "password" && parts[0] === "p" && parts.length === 3) {
    return same(
      parts[2]!,
      sign(["pw", report.id, String(exp), report.password_hash ?? ""], secret),
    );
  }
  if (report.access === "emails" && parts[0] === "e" && parts.length === 4) {
    const email = Buffer.from(parts[2]!, "base64url").toString();
    if (!(report.allowed_emails ?? []).includes(email)) return false;
    return same(parts[3]!, sign(["em", report.id, String(exp), email], secret));
  }
  return false;
}

export type TryResult = { ok: true } | { ok: false; message: string };

const LOCKED = "Too many wrong passwords. Try again in an hour.";

/** A password attempt. Only wrong ones count: 10 an hour per address
 * and report. */
export async function tryPassword(
  admin: Admin,
  report: Pick<ReportRow, "id" | "password_hash">,
  password: string,
  ip: string,
): Promise<TryResult> {
  const key = `report-password:${report.id}:${ip}`;
  if (await rateLimitSpent(admin, key, WRONG_PASSWORDS_PER_HOUR, HOUR))
    return { ok: false, message: LOCKED };
  if (
    report.password_hash &&
    password.length > 0 &&
    password.length <= 200 &&
    (await verifyPassword(password, report.password_hash))
  )
    return { ok: true };
  // The 10th wrong one locks it, and says so (bug list HF-42), rather
  // than the 11th.
  const { allowed } = await hitRateLimit(admin, key, WRONG_PASSWORDS_PER_HOUR, HOUR);
  const locked =
    !allowed || (await rateLimitSpent(admin, key, WRONG_PASSWORDS_PER_HOUR, HOUR));
  return { ok: false, message: locked ? LOCKED : "That password isn't right." };
}

function hashCode(
  reportId: string,
  email: string,
  code: string,
  secret?: string,
): string {
  return sign(["code", reportId, email, code], secret);
}

/** The same answer whether or not the address is on the list, so the
 * page can't be used to find out who is. */
export const CODE_SENT =
  "If that email is on the list for this report, we've sent it a 6-digit code.";

/**
 * Sends a code to an address on the report's list. Addresses not on it
 * get the same answer and no email. Limited per address and report
 * (one every 30 seconds, 5 an hour) and per visitor address.
 */
export async function sendReportCode(
  admin: Admin,
  report: Pick<ReportRow, "id" | "workspace_id" | "title" | "allowed_emails">,
  rawEmail: string,
  ip: string,
  options: { send?: Send | null; now?: Date; secret?: string } = {},
): Promise<TryResult> {
  const email = cleanAddress(rawEmail);
  if (!email) return { ok: false, message: "Enter a valid email address." };
  const visitor = await hitRateLimit(
    admin,
    `report-code-ip:${report.id}:${ip}`,
    10,
    HOUR,
  );
  if (!visitor.allowed)
    return { ok: false, message: "Too many codes asked for. Try again later." };
  if (!(report.allowed_emails ?? []).includes(email)) return { ok: true };

  const now = options.now ?? new Date();
  const send = options.send === undefined ? defaultSender() : options.send;
  if (!send) return { ok: false, message: "Codes can't be sent right now." };
  const { data: existing } = await admin
    .from("report_codes")
    .select("sends, last_sent_at")
    .eq("report_id", report.id)
    .eq("email", email)
    .maybeSingle();
  let sends = 1;
  if (existing) {
    const since = now.getTime() - Date.parse(existing.last_sent_at);
    if (since < RESEND_AFTER_MS)
      return { ok: false, message: "Wait 30 seconds before asking for another code." };
    sends = since > HOUR ? 1 : existing.sends + 1;
    if (sends > CODE_SENDS_PER_HOUR)
      return {
        ok: false,
        message: "Too many codes for this email. Use the last one we sent.",
      };
  }
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const { error } = await admin.from("report_codes").upsert(
    {
      report_id: report.id,
      email,
      code_hash: hashCode(report.id, email, code, options.secret),
      expires_at: new Date(now.getTime() + CODE_TTL_MS).toISOString(),
      attempts: 0,
      sends,
      last_sent_at: now.toISOString(),
    },
    { onConflict: "report_id,email" },
  );
  if (error) return { ok: false, message: "Couldn't send a code. Try again." };
  await takeQuota(admin, report.workspace_id, "emails", 1, { countOnly: true }).catch(
    () => undefined,
  );
  const title = report.title.trim() || "a results report";
  const sent = await send({
    to: [email],
    subject: cleanSubject(`${code} is your code for ${title}`),
    text: `Your code is ${code}. Enter it on the report page to open “${title}”. It expires in 10 minutes.\n\nIf you didn't ask for it, ignore this email.`,
    html: renderEmailHtml({
      tag: "Your code",
      tagColor: "#17181c",
      title: code,
      body: `Enter this code to open the report “${title}”. It expires in 10 minutes.`,
      fine: "If you didn't ask for it, ignore this email: nothing happens without the code.",
      sentTo: email,
    }),
  });
  return sent.ok
    ? { ok: true }
    : { ok: false, message: "Couldn't send a code. Try again." };
}

/** Checks a code; 5 tries per code. */
export async function checkReportCode(
  admin: Admin,
  report: Pick<ReportRow, "id" | "allowed_emails">,
  rawEmail: string,
  code: string,
  options: { now?: Date; secret?: string } = {},
): Promise<{ ok: true; email: string } | { ok: false; message: string }> {
  const email = cleanAddress(rawEmail);
  const wrong = {
    ok: false as const,
    message: "That code isn't right, or it has expired.",
  };
  if (!email || !/^\d{6}$/.test(code.trim())) return wrong;
  if (!(report.allowed_emails ?? []).includes(email)) return wrong;
  const { data: row } = await admin
    .from("report_codes")
    .select("code_hash, expires_at, attempts")
    .eq("report_id", report.id)
    .eq("email", email)
    .maybeSingle();
  const now = options.now ?? new Date();
  if (!row || Date.parse(row.expires_at) <= now.getTime()) return wrong;
  if (row.attempts >= CODE_ATTEMPTS)
    return { ok: false, message: "Too many tries. Ask for a new code." };
  if (!same(row.code_hash, hashCode(report.id, email, code.trim(), options.secret))) {
    await admin
      .from("report_codes")
      .update({ attempts: row.attempts + 1 })
      .eq("report_id", report.id)
      .eq("email", email);
    return wrong;
  }
  // Used: it can't open the report a second time.
  await admin.from("report_codes").delete().eq("report_id", report.id).eq("email", email);
  return { ok: true, email };
}
