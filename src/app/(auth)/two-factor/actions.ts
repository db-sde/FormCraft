"use server";

import { cookies } from "next/headers";
import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeNextPath } from "@/lib/http/safe-next-path";
import { RECOVERY_NOTICE_COOKIE } from "@/lib/auth/recovery-notice";
import { hitRateLimit } from "@/domains/abuse";
import { auditUser } from "@/domains/audit";
import {
  needsSecondFactor,
  redeemRecoveryCode,
  removeSecondFactor,
  replaceRecoveryCodes,
  verifiedTotpFactor,
} from "@/domains/identity/mfa";

export type TwoFactorResult = { error?: string };

const TOO_MANY = "Too many attempts. Wait a few minutes and try again.";

/** Signed in with a password (aal1) but owing the second factor. */
async function signedIn() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

async function allowAttempt(userId: string): Promise<boolean> {
  const limit = await hitRateLimit(
    createAdminClient(),
    `mfa:${userId}`,
    10,
    10 * 60 * 1000,
  );
  return limit.allowed;
}

/** Sign-in step two: the code from the authenticator app. */
export async function verifyTwoFactorAction(
  _prev: TwoFactorResult,
  formData: FormData,
): Promise<TwoFactorResult> {
  const code = String(formData.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { error: "Enter the 6-digit code from your app." };
  const { supabase, user } = await signedIn();
  if (!(await allowAttempt(user.id))) return { error: TOO_MANY };
  const factor = await verifiedTotpFactor(supabase);
  if (!factor) redirect(safeNextPath(formData.get("next")), RedirectType.replace);
  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId: factor.id,
    code,
  });
  if (error) return { error: "That code didn't work. Codes change every 30 seconds." };
  redirect(safeNextPath(formData.get("next")), RedirectType.replace);
}

/** Sign-in with a recovery code (bug list HF-01): the code passes the
 * second factor for this sign-in only. The authenticator stays on and
 * the next sign-in asks for it again. */
export async function redeemRecoveryCodeAction(
  _prev: TwoFactorResult,
  formData: FormData,
): Promise<TwoFactorResult> {
  const code = String(formData.get("recoveryCode") ?? "");
  const { supabase, user } = await signedIn();
  if (!(await allowAttempt(user.id))) return { error: TOO_MANY };
  const { data: claims } = await supabase.auth.getClaims();
  const sessionId = claims?.claims.session_id;
  if (typeof sessionId !== "string" || !sessionId)
    return { error: "Your sign-in expired. Log in again." };
  const admin = createAdminClient();
  const left = await redeemRecoveryCode(admin, user.id, code, sessionId);
  if (left === null)
    return { error: "That recovery code isn't valid or was already used." };
  await auditUser(admin, user.id, "security.recovery_code_used");
  (await cookies()).set(RECOVERY_NOTICE_COOKIE, String(left), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24,
  });
  redirect(safeNextPath(formData.get("next")), RedirectType.replace);
}

/** Closes the recovery-code banner. */
export async function dismissRecoveryNoticeAction(): Promise<void> {
  (await cookies()).delete(RECOVERY_NOTICE_COOKIE);
}

const Code = z.string().regex(/^\d{6}$/);

/** Settings: start setting up an authenticator, on the server (the
 * session cookie isn't readable by page scripts: QA FC17-19). Any set-up
 * started and never finished is dropped first. */
export async function beginTwoFactorAction(): Promise<
  | { ok: true; factorId: string; qr: string; secret: string }
  | { ok: false; message: string }
> {
  const { supabase } = await signedIn();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  for (const f of factors?.all ?? [])
    if (f.factor_type === "totp" && f.status === "unverified")
      await supabase.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)}`,
  });
  if (error || !data) {
    return { ok: false, message: "Couldn't start setting up two-factor authentication." };
  }
  return { ok: true, factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

/** Settings: finish setting up an authenticator. beginTwoFactorAction enrolled a
 * factor; the code proves the app has it. Returns recovery codes, once. */
export async function confirmTwoFactorAction(
  factorId: string,
  code: string,
): Promise<{ ok: true; recoveryCodes: string[] } | { ok: false; message: string }> {
  if (!Code.safeParse(code).success || !z.string().uuid().safeParse(factorId).success)
    return { ok: false, message: "Enter the 6-digit code from your app." };
  const { supabase, user } = await signedIn();
  if (!(await allowAttempt(user.id))) return { ok: false, message: TOO_MANY };
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error)
    return {
      ok: false,
      message: "That code didn't work. Codes change every 30 seconds.",
    };
  const admin = createAdminClient();
  const recoveryCodes = await replaceRecoveryCodes(admin, user.id);
  await auditUser(admin, user.id, "security.mfa_enabled");
  return { ok: true, recoveryCodes };
}

/** Settings: new recovery codes. Needs a session that passed 2FA. */
export async function regenerateRecoveryCodesAction(): Promise<
  { ok: true; recoveryCodes: string[] } | { ok: false; message: string }
> {
  const { supabase, user } = await signedIn();
  if ((await needsSecondFactor(supabase)) || !(await verifiedTotpFactor(supabase)))
    return { ok: false, message: "Two-factor authentication isn't on." };
  const recoveryCodes = await replaceRecoveryCodes(createAdminClient(), user.id);
  (await cookies()).delete(RECOVERY_NOTICE_COOKIE);
  return { ok: true, recoveryCodes };
}

/** Settings: turn 2FA off. Needs a session that passed 2FA and a current
 * code, so a borrowed signed-in browser isn't enough. */
export async function disableTwoFactorAction(
  code: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!Code.safeParse(code).success)
    return { ok: false, message: "Enter the 6-digit code from your app." };
  const { supabase, user } = await signedIn();
  if (!(await allowAttempt(user.id))) return { ok: false, message: TOO_MANY };
  const factor = await verifiedTotpFactor(supabase);
  if (!factor) return { ok: false, message: "Two-factor authentication isn't on." };
  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId: factor.id,
    code,
  });
  if (error)
    return {
      ok: false,
      message: "That code didn't work. Codes change every 30 seconds.",
    };
  const admin = createAdminClient();
  await removeSecondFactor(admin, user.id);
  await auditUser(admin, user.id, "security.mfa_disabled");
  await supabase.auth.refreshSession();
  return { ok: true };
}
