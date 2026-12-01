"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { rateLimit } from "@/domains/abuse/limit";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { adminSurfaceEnabled } from "@/lib/admin/surface";
import { INVITE_TOKEN, STAFF_PASSWORD_MIN, inviteHash } from "./invite-token";

const Join = z
  .object({
    token: z.string().regex(INVITE_TOKEN),
    password: z.string().min(STAFF_PASSWORD_MIN).max(200),
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"] });

export type JoinState = { error?: string };

const STATUS_MESSAGE: Record<string, string> = {
  not_found: "This invite link isn't valid. Ask for a new one.",
  used: "This invite has already been used. Sign in instead.",
  revoked: "This invite was revoked. Ask for a new one.",
  expired: "This invite has expired. Ask for a new one.",
  rejected: "This invite wasn't approved. Ask for a new one.",
  awaiting_approval:
    "This invite is waiting for a second person's approval. Try again later.",
  account_exists:
    "That email already has a FormCraft account. Ask for an invite to a staff-only email.",
  wrong_account: "This invite is for a different email.",
};

/**
 * Accepts a staff invite (decided 1 Dec 2026): makes the account for the
 * invite's email with the chosen password, makes it staff (the database
 * checks the invite: ready, unused, approved when the role needs it), and
 * signs them in, on to authenticator set-up. If the database refuses,
 * the account just made is deleted again.
 */
export async function acceptStaffInviteAction(
  _prev: JoinState,
  form: FormData,
): Promise<JoinState> {
  if (!adminSurfaceEnabled()) return { error: "Not available." };
  const ip = await getClientIpFromHeaders();
  if (!(await rateLimit(`staff-join:${ip}`, 10, 60 * 60 * 1000)).allowed) {
    return { error: "Too many attempts. Wait a few minutes and try again." };
  }
  const parsed = Join.safeParse({
    token: form.get("token"),
    password: form.get("password"),
    confirmPassword: form.get("confirmPassword"),
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    if (issue?.path[0] === "confirmPassword")
      return { error: "The passwords don't match." };
    if (issue?.path[0] === "password") {
      return { error: `Use at least ${STAFF_PASSWORD_MIN} characters.` };
    }
    return { error: STATUS_MESSAGE.not_found };
  }
  const hash = inviteHash(parsed.data.token);
  const admin = createAdminClient();
  const { data: found } = await admin.rpc("staff_invite_lookup", { p_token_hash: hash });
  const invite = found as { ok: boolean; status?: string; email?: string; code?: string };
  if (!invite?.ok || invite.status !== "ready" || !invite.email) {
    return { error: STATUS_MESSAGE[invite?.status ?? invite?.code ?? "not_found"] };
  }

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: invite.email,
    password: parsed.data.password,
    email_confirm: true,
  });
  if (createError || !created.user) {
    return {
      error: /registered|exists/i.test(createError?.message ?? "")
        ? STATUS_MESSAGE.account_exists
        : "Couldn't create your account. Try again.",
    };
  }
  const { data: accepted } = await admin.rpc("staff_invite_accept", {
    p_token_hash: hash,
    p_user_id: created.user.id,
  });
  const result = accepted as { ok: boolean; code?: string } | null;
  if (!result?.ok) {
    await admin.auth.admin.deleteUser(created.user.id);
    return { error: STATUS_MESSAGE[result?.code ?? ""] ?? "Couldn't accept the invite." };
  }

  const supabase = await createServerSupabaseClient();
  await supabase.auth.signOut();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: invite.email,
    password: parsed.data.password,
  });
  if (signInError) redirect("/admin/login");
  redirect("/admin/two-factor");
}
