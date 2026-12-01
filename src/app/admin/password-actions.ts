"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { rateLimit } from "@/domains/abuse/limit";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { adminSurfaceEnabled } from "@/lib/admin/surface";

export type PasswordState = { error?: string; ok?: string };

const SENT =
  "If that's a staff account, we've emailed it a link to reset the password. The link works for an hour.";

/**
 * Staff "Forgot password?" (decided 1 Dec 2026): emails a reset link, but
 * only to an active staff account; the answer is the same either way, so
 * it never says whether an email is staff.
 */
export async function requestStaffResetAction(
  _prev: PasswordState,
  form: FormData,
): Promise<PasswordState> {
  if (!adminSurfaceEnabled()) return { error: "Not available." };
  const email = z
    .string()
    .trim()
    .toLowerCase()
    .email()
    .max(254)
    .safeParse(form.get("email"));
  if (!email.success) return { error: "Enter your staff email." };
  const ip = await getClientIpFromHeaders();
  if (
    !(await rateLimit(`staff-reset:${ip}`, 10, 60 * 60 * 1000)).allowed ||
    !(await rateLimit(`staff-reset:${email.data}`, 3, 60 * 60 * 1000)).allowed
  ) {
    // Said as "sent", so a flood learns nothing either.
    return { ok: SENT };
  }
  const { data: isStaff } = await createAdminClient().rpc("staff_email_active", {
    p_email: email.data,
  });
  if (isStaff === true) {
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
    const proto =
      h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
    const supabase = await createServerSupabaseClient();
    await supabase.auth.resetPasswordForEmail(email.data, {
      redirectTo: `${proto}://${host}/auth/confirm?next=${encodeURIComponent("/admin/reset-password")}`,
    });
  }
  return { ok: SENT };
}

const NewPassword = z
  .object({
    password: z.string().min(12).max(200),
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"] });

/**
 * Sets the new password, after the emailed link and a code from the
 * authenticator (the reset page sends them through two-factor first).
 * Every other session of theirs is signed out.
 */
export async function setStaffPasswordAction(
  _prev: PasswordState,
  form: FormData,
): Promise<PasswordState> {
  if (!adminSurfaceEnabled()) return { error: "Not available." };
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/admin/forgot-password?expired=1");
  const [{ data: aal }, { data: factors }] = await Promise.all([
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    supabase.auth.mfa.listFactors(),
  ]);
  const hasFactor = Boolean(factors?.totp?.some((f) => f.status === "verified"));
  if (hasFactor && aal?.currentLevel !== "aal2") {
    redirect(`/admin/two-factor?next=${encodeURIComponent("/admin/reset-password")}`);
  }
  const parsed = NewPassword.safeParse({
    password: form.get("password"),
    confirmPassword: form.get("confirmPassword"),
  });
  if (!parsed.success) {
    return parsed.error.issues[0]?.path[0] === "confirmPassword"
      ? { error: "The passwords don't match." }
      : { error: "Use at least 12 characters." };
  }
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    return {
      error: /same|different/i.test(error.message)
        ? "Choose a password you haven't used for this account."
        : "Couldn't save the password. Nothing changed. Try again.",
    };
  }
  await supabase.auth.signOut({ scope: "others" });
  redirect("/admin");
}
