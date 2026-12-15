"use server";

import { redirect } from "next/navigation";
import { hitRateLimit } from "@/domains/abuse";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { deleteAccount } from "@/domains/identity";
import { requireUser } from "@/lib/auth/require-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { planBlocks } from "@/domains/billing/entitlements";

export type AccountResult =
  { ok: true; message?: string } | { ok: false; message: string };

export async function updateNameAction(fullName: string): Promise<AccountResult> {
  const name = fullName.trim();
  if (!name || name.length > 100)
    return { ok: false, message: "Enter a name up to 100 characters." };
  const { supabase, user } = await requireUser();
  const { error } = await supabase.auth.updateUser({ data: { full_name: name } });
  if (error) return { ok: false, message: "Couldn't update your name." };
  await supabase.from("profiles").update({ full_name: name }).eq("id", user.id);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function updateEmailAction(email: string): Promise<AccountResult> {
  const parsed = z.string().trim().email().max(254).safeParse(email);
  if (!parsed.success) return { ok: false, message: "Enter a valid email address." };
  const { supabase } = await requireUser();
  const { error } = await supabase.auth.updateUser(
    { email: parsed.data },
    {
      emailRedirectTo: `${process.env.NEXT_PUBLIC_APP_URL}/auth/confirm?next=/settings`,
    },
  );
  if (error)
    return { ok: false, message: error.message || "Couldn't change your email." };
  return {
    ok: true,
    // Supabase is configured to confirm email changes from both
    // inboxes (double_confirm_changes), so say so — otherwise people click
    // one link, nothing changes, and it looks broken.
    message: `We sent a confirmation link to your current address and one to ${parsed.data}. Your email changes once you've clicked both.`,
  };
}

export async function updatePasswordAction(
  password: string,
  currentPassword: string,
): Promise<AccountResult> {
  if (typeof password !== "string" || password.length < 8) {
    return { ok: false, message: "Use at least 8 characters." };
  }
  const { supabase, user } = await requireUser();
  // Someone at an unlocked laptop (or holding a stolen session) mustn't
  // be able to lock the owner out: the current password has to be right
  // first. Decided here, not by the caller — a server action's arguments
  // are whatever the request sends. Accounts that never had a password
  // (single sign-on) have nothing to check.
  const hasPassword = (user.app_metadata?.providers as string[] | undefined)?.includes(
    "email",
  );
  if (hasPassword) {
    // Checking it is a password guess, so it's limited like logging in.
    const limit = await hitRateLimit(
      createAdminClient(),
      `password-check:${user.id}`,
      5,
      15 * 60 * 1000,
    );
    if (!limit.allowed) {
      return {
        ok: false,
        message: "Too many attempts. Wait a few minutes, then try again.",
      };
    }
    if (typeof currentPassword !== "string" || !currentPassword) {
      return { ok: false, message: "Enter your current password." };
    }
    const { error: checkError } = await supabase.auth.signInWithPassword({
      email: user.email ?? "",
      password: currentPassword,
    });
    if (checkError) return { ok: false, message: "Your current password isn't right." };
  }
  const { error } = await supabase.auth.updateUser({ password });
  if (error)
    return { ok: false, message: error.message || "Couldn't change your password." };
  return { ok: true, message: "Password updated." };
}

export async function renameWorkspaceAction(
  workspaceId: string,
  name: string,
): Promise<AccountResult> {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 80)
    return { ok: false, message: "Enter a name up to 80 characters." };
  if (!z.string().uuid().safeParse(workspaceId).success)
    return { ok: false, message: "Workspace not found." };
  const { supabase } = await requireUser();
  // Row-level security only lets the owner update a workspace; a
  // non-owner's update matches no rows.
  const { data, error } = await supabase
    .from("workspaces")
    .update({ name: trimmed })
    .eq("id", workspaceId)
    .select("id");
  if (error || !data?.length)
    return { ok: false, message: "Only the workspace owner can rename it." };
  revalidatePath("/", "layout");
  return { ok: true, message: "Workspace renamed." };
}

/** Deletes the signed-in user's account and all their data. Requires
 * typing the account email as confirmation. */
export async function deleteAccountAction(confirmEmail: string): Promise<AccountResult> {
  const { supabase, user } = await requireUser();
  if (confirmEmail.trim().toLowerCase() !== (user.email ?? "").toLowerCase()) {
    return { ok: false, message: "Type your account email exactly to confirm." };
  }
  try {
    await deleteAccount(createAdminClient(), user.id);
  } catch {
    return {
      ok: false,
      message: "Couldn't delete your account. Please try again or contact support.",
    };
  }
  await supabase.auth.signOut();
  redirect("/?account=deleted");
}

const RETENTION_DAYS = [null, 30, 90, 180, 365, 730] as const;

/** Workspace retention policy for completed responses (P3.16), owner
 * and admins only. Applied by the daily retention job. */
export async function setResponseRetentionAction(
  days: number | null,
): Promise<AccountResult> {
  if (!RETENTION_DAYS.includes(days as never)) {
    return { ok: false, message: "Choose one of the listed periods." };
  }
  const { getCurrentWorkspace } = await import("@/lib/auth/current-workspace");
  const { canAdmin } = await import("@/domains/workspaces");
  const { audit } = await import("@/domains/audit");
  const { user, workspace, supabase } = await getCurrentWorkspace();
  if (!canAdmin(workspace.role))
    return { ok: false, message: "Only the owner and admins can change this." };
  if (days !== null) {
    const blocked = await planBlocks(supabase, workspace.id, "auto_deletion");
    if (blocked) return { ok: false, message: blocked };
  }
  const admin = createAdminClient();
  const { error } = await admin
    .from("workspaces")
    .update({ response_retention_days: days })
    .eq("id", workspace.id);
  if (error) return { ok: false, message: "Couldn't save that." };
  await audit(admin, {
    workspaceId: workspace.id,
    actorId: user.id,
    action: "retention.changed",
    metadata: { days },
  });
  revalidatePath("/settings");
  return {
    ok: true,
    message: days
      ? `Responses older than ${days} days will be deleted.`
      : "Responses are kept.",
  };
}

/**
 * Settings → Custom code (P2 spec 7): the workspace's code, which runs
 * on every form that keeps "Use the workspace's code too" on. Owners
 * and admins, on a plan with custom code (clearing it never needs one).
 */
export async function saveWorkspaceCustomCodeAction(
  input: import("@/domains/custom-code/rules").CustomCodeInput,
): Promise<{ ok: true; flagged?: boolean } | { ok: false; message: string }> {
  const { getCurrentWorkspace } = await import("@/lib/auth/current-workspace");
  const { canAdmin } = await import("@/domains/workspaces");
  const { CustomCodeInput, hasCode } = await import("@/domains/custom-code/rules");
  const { saveCustomCode } = await import("@/domains/custom-code/server");
  const { user, workspace, supabase } = await getCurrentWorkspace();
  if (!canAdmin(workspace.role))
    return { ok: false, message: "Only the owner and admins can change this." };
  const parsed = CustomCodeInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the code." };
  }
  if (hasCode(parsed.data)) {
    const blocked = await planBlocks(supabase, workspace.id, "custom_code");
    if (blocked) return { ok: false, message: blocked };
  }
  const result = await saveCustomCode(
    createAdminClient(),
    { workspaceId: workspace.id, formId: null },
    user.id,
    parsed.data,
  );
  if (!result.ok) return result;
  revalidatePath("/settings");
  return { ok: true, flagged: result.flagged };
}
