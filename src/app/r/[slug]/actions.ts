"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { loadPublicReport } from "@/domains/reports/load";
import {
  accessCookieName,
  checkReportCode,
  CODE_SENT,
  emailCookie,
  passwordCookie,
  sendReportCode,
  tryPassword,
} from "@/domains/reports/access";

/**
 * Opening a password or emails-list report (P2 spec 9). Each call loads
 * the report afresh: a revoked, ended or paused report opens for nobody.
 */

type Result = { ok: true; message?: string } | { ok: false; message: string };

const Slug = z.string().regex(/^[A-Za-z0-9]{22}$/);
const GONE: Result = { ok: false, message: "This report is no longer shared." };

async function open(slug: string) {
  if (!Slug.safeParse(slug).success) return null;
  const admin = createAdminClient();
  const found = await loadPublicReport(admin, slug);
  return found.state === "open" ? { admin, report: found.report } : null;
}

/** One cookie per report, for its page and its PDF route. */
async function setCookie(reportId: string, value: string, maxAge: number) {
  (await cookies()).set(accessCookieName(reportId), value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  });
}

export async function unlockReportAction(
  slug: string,
  password: string,
): Promise<Result> {
  const found = await open(slug);
  if (!found || found.report.access !== "password") return GONE;
  const result = await tryPassword(
    found.admin,
    found.report,
    String(password ?? ""),
    await getClientIpFromHeaders(),
  );
  if (!result.ok) return result;
  const cookie = passwordCookie(found.report);
  await setCookie(found.report.id, cookie.value, cookie.maxAge);
  return { ok: true };
}

export async function sendReportCodeAction(slug: string, email: string): Promise<Result> {
  const found = await open(slug);
  if (!found || found.report.access !== "emails") return GONE;
  const result = await sendReportCode(
    found.admin,
    found.report,
    String(email ?? ""),
    await getClientIpFromHeaders(),
  );
  return result.ok ? { ok: true, message: CODE_SENT } : result;
}

export async function checkReportCodeAction(
  slug: string,
  email: string,
  code: string,
): Promise<Result> {
  const found = await open(slug);
  if (!found || found.report.access !== "emails") return GONE;
  const result = await checkReportCode(
    found.admin,
    found.report,
    String(email ?? ""),
    String(code ?? ""),
  );
  if (!result.ok) return result;
  const cookie = emailCookie(found.report, result.email);
  await setCookie(found.report.id, cookie.value, cookie.maxAge);
  return { ok: true };
}
