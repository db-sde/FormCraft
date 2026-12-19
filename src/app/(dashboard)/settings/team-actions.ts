"use server";

import { recordAudit } from "@/domains/audit/record";
import { inviteAllowed } from "@/domains/workspaces/security";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  acceptInvitation,
  acceptInvitationById,
  canAdmin,
  declineInvitationById,
  renewInvitation,
  changeMemberRole,
  createInvitation,
  INVITABLE_ROLES,
  removeMember,
  revokeInvitation,
  TeamError,
  sanitizeOverrides,
  type InvitableRole,
} from "@/domains/workspaces";
import { sendInvitationEmail } from "@/domains/notifications/invite";
import { workspaceEmailBrand } from "@/domains/notifications/branding";
import { appBaseUrlFor } from "@/domains/white-label/app-host";
import { getCurrentWorkspace, WORKSPACE_COOKIE } from "@/lib/auth/current-workspace";
import { requireUser } from "@/lib/auth/require-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { audit } from "@/domains/audit";
import { planBlocks } from "@/domains/billing/entitlements";

export type TeamResult =
  { ok: true; message?: string; link?: string } | { ok: false; message: string };

const Role = z.enum(INVITABLE_ROLES);

/** Invites someone by email (admins). Sends the link when email is set
 * up; either way the link is returned so it can be shared directly. */
export async function inviteMemberAction(
  email: string,
  role: InvitableRole,
): Promise<TeamResult> {
  const parsedEmail = z.string().trim().email().max(254).safeParse(email);
  if (!parsedEmail.success) return { ok: false, message: "Enter a valid email address." };
  if (!Role.safeParse(role).success) return { ok: false, message: "Choose a role." };
  const { user, workspace } = await getCurrentWorkspace();
  if (!canAdmin(workspace.role)) {
    return { ok: false, message: "Only the owner and admins can invite people." };
  }
  const admin = createAdminClient();
  if (!(await hitRateLimit(admin, `invite:${user.id}`, 30, 3_600_000)).allowed) {
    return { ok: false, message: "That's a lot of invitations. Try again later." };
  }
  // Allowed invite domains (P2 spec 13): anyone else is refused, and the
  // attempt is recorded.
  const { data: rules } = await admin
    .from("workspaces")
    .select("invite_domains")
    .eq("id", workspace.id)
    .single();
  const domains = rules?.invite_domains ?? [];
  if (!inviteAllowed(parsedEmail.data, domains)) {
    await audit(admin, {
      workspaceId: workspace.id,
      actorId: user.id,
      actorEmail: user.email ?? null,
      action: "member.invite_blocked",
      outcome: "denied",
      metadata: { domain: parsedEmail.data.split("@").pop()?.toLowerCase() ?? null },
    });
    return {
      ok: false,
      message: `This workspace only invites people with ${domains
        .map((d) => `@${d}`)
        .join(", ")} emails. An admin can change this in Settings → Security.`,
    };
  }
  try {
    const { path } = await createInvitation(admin, {
      workspaceId: workspace.id,
      email: parsedEmail.data,
      role,
      invitedBy: user.id,
    });
    // The agency's own sign-in address, when it has one (white-label C).
    const link = `${await appBaseUrlFor(admin, workspace.id)}${path}`;
    await audit(admin, {
      workspaceId: workspace.id,
      actorId: user.id,
      action: "member.invited",
      metadata: { role },
    });
    const sent = await sendInvitationEmail({
      to: parsedEmail.data.toLowerCase(),
      workspaceName: workspace.name,
      inviterName:
        (user.user_metadata?.full_name as string | undefined) || user.email || "",
      role,
      link,
      sender: await workspaceEmailBrand(admin, workspace.id),
    });
    revalidatePath("/settings");
    return {
      ok: true,
      link,
      message: sent
        ? `Invitation sent to ${parsedEmail.data}.`
        : process.env.RESEND_API_KEY
          ? "We couldn't email them just now, so share this link with them yourself."
          : "Email invites aren't set up on this site yet, so share this link with them yourself.",
    };
  } catch (error) {
    if (error instanceof TeamError) return { ok: false, message: error.message };
    return { ok: false, message: "Couldn't create the invitation. Please try again." };
  }
}

export async function changeRoleAction(
  userId: string,
  role: InvitableRole,
): Promise<TeamResult> {
  if (!z.string().uuid().safeParse(userId).success || !Role.safeParse(role).success) {
    return { ok: false, message: "Something's not right with that change." };
  }
  const { supabase, workspace } = await getCurrentWorkspace();
  try {
    await changeMemberRole(supabase, workspace.id, userId, role);
    await recordAudit({
      workspaceId: workspace.id,
      actorId: (await supabase.auth.getUser()).data.user?.id ?? null,
      action: "member.role_changed",
      target: { type: "user", id: userId },
      metadata: { role },
    });
    revalidatePath("/settings");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof TeamError ? error.message : "Couldn't change that.",
    };
  }
}

export async function removeMemberAction(userId: string): Promise<TeamResult> {
  if (!z.string().uuid().safeParse(userId).success)
    return { ok: false, message: "Not found." };
  const { supabase, workspace } = await getCurrentWorkspace();
  try {
    await removeMember(supabase, workspace.id, userId);
    await recordAudit({
      workspaceId: workspace.id,
      actorId: (await supabase.auth.getUser()).data.user?.id ?? null,
      action: "member.removed",
      target: { type: "user", id: userId },
    });
    revalidatePath("/settings");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof TeamError ? error.message : "Couldn't remove them.",
    };
  }
}

/** Leaves a workspace you don't own (members can always leave). */
export async function leaveWorkspaceAction(): Promise<TeamResult> {
  const { user, workspace } = await getCurrentWorkspace();
  if (workspace.role === "owner") {
    return { ok: false, message: "The owner can't leave their own workspace." };
  }
  const { error } = await createAdminClient()
    .from("workspace_members")
    .delete()
    .eq("workspace_id", workspace.id)
    .eq("user_id", user.id);
  if (error) return { ok: false, message: "Couldn't leave the workspace." };
  await recordAudit({
    workspaceId: workspace.id,
    actorId: user.id,
    action: "member.left",
  });
  (await cookies()).delete(WORKSPACE_COOKIE);
  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function revokeInvitationAction(invitationId: string): Promise<TeamResult> {
  if (!z.string().uuid().safeParse(invitationId).success)
    return { ok: false, message: "Not found." };
  const { supabase, workspace } = await getCurrentWorkspace();
  try {
    await revokeInvitation(supabase, workspace.id, invitationId);
    await recordAudit({
      workspaceId: workspace.id,
      actorId: (await supabase.auth.getUser()).data.user?.id ?? null,
      action: "invitation.revoked",
      target: { type: "invitation", id: invitationId },
    });
    revalidatePath("/settings");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof TeamError ? error.message : "Couldn't cancel it.",
    };
  }
}

/**
 * A new link for a pending invitation (bug list HF-23), as an admin:
 * "Resend" emails it, "Copy invite link" returns it to copy. Either way
 * the earlier link stops working and says it was replaced.
 */
export async function renewInvitationAction(
  invitationId: string,
  send: boolean,
): Promise<TeamResult> {
  if (!z.string().uuid().safeParse(invitationId).success)
    return { ok: false, message: "Not found." };
  const { user, workspace } = await getCurrentWorkspace();
  if (!canAdmin(workspace.role))
    return { ok: false, message: "Only the owner and admins can manage invitations." };
  const admin = createAdminClient();
  if (!(await hitRateLimit(admin, `invite:${user.id}`, 30, 3_600_000)).allowed)
    return { ok: false, message: "That's a lot of invitations. Try again later." };
  try {
    const { path, email, role } = await renewInvitation(
      admin,
      workspace.id,
      invitationId,
    );
    const link = `${await appBaseUrlFor(admin, workspace.id)}${path}`;
    await audit(admin, {
      workspaceId: workspace.id,
      actorId: user.id,
      action: send ? "invitation.resent" : "invitation.link_copied",
      target: { type: "invitation", id: invitationId },
    });
    revalidatePath("/settings");
    if (!send)
      return { ok: true, link, message: "New link copied. The old one no longer works." };
    const sent = await sendInvitationEmail({
      to: email,
      workspaceName: workspace.name,
      inviterName:
        (user.user_metadata?.full_name as string | undefined) || user.email || "",
      role,
      link,
      sender: await workspaceEmailBrand(admin, workspace.id),
    });
    return {
      ok: true,
      link,
      message: sent
        ? `Sent again to ${email}. The old link no longer works.`
        : "We couldn't email them just now, so share this link with them yourself.",
    };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof TeamError ? error.message : "Couldn't make a new link.",
    };
  }
}

/** Accepts or declines an invitation from the invitee's own dashboard
 * (HF-23): matched to the address they're signed in with. */
export async function answerInvitationAction(
  invitationId: string,
  accept: boolean,
): Promise<TeamResult> {
  if (!z.string().uuid().safeParse(invitationId).success)
    return { ok: false, message: "Not found." };
  const { user } = await requireUser();
  const admin = createAdminClient();
  if (!accept) {
    try {
      await declineInvitationById(admin, invitationId, user.email ?? "");
    } catch (error) {
      return {
        ok: false,
        message: error instanceof TeamError ? error.message : "Couldn't decline it.",
      };
    }
    revalidatePath("/dashboard");
    return { ok: true, message: "Declined." };
  }
  let workspaceId: string;
  try {
    workspaceId = await acceptInvitationById(admin, invitationId, {
      id: user.id,
      email: user.email,
    });
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof TeamError ? error.message : "Couldn't accept the invitation.",
    };
  }
  return joined(user.id, workspaceId);
}

async function joined(userId: string, workspaceId: string): Promise<never> {
  await recordAudit({ workspaceId, actorId: userId, action: "member.joined" });
  (await cookies()).set(WORKSPACE_COOKIE, workspaceId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath("/", "layout");
  redirect("/dashboard");
}

/** Accepts an invitation as the signed-in user and opens that workspace. */
export async function acceptInvitationAction(token: string): Promise<TeamResult> {
  const { user } = await requireUser();
  let workspaceId: string;
  try {
    workspaceId = await acceptInvitation(createAdminClient(), token, {
      id: user.id,
      email: user.email,
    });
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof TeamError ? error.message : "Couldn't accept the invitation.",
    };
  }
  await recordAudit({
    workspaceId,
    actorId: user.id,
    action: "member.joined",
  });
  (await cookies()).set(WORKSPACE_COOKIE, workspaceId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath("/", "layout");
  redirect("/dashboard");
}

/** Per-member permission overrides (P3.15), admins only (RLS). */
export async function setMemberPermissionsAction(
  userId: string,
  overrides: Record<string, boolean>,
): Promise<TeamResult> {
  if (!z.string().uuid().safeParse(userId).success)
    return { ok: false, message: "Not found." };
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!canAdmin(workspace.role))
    return { ok: false, message: "Only the owner and admins can do this." };
  const clean = sanitizeOverrides(overrides);
  // Per-person permissions are Pro and up; going back to the role's
  // defaults (no overrides) is always allowed.
  if (Object.keys(clean).length > 0) {
    const blocked = await planBlocks(supabase, workspace.id, "granular_permissions");
    if (blocked) return { ok: false, message: blocked };
  }
  const { data, error } = await supabase
    .from("workspace_members")
    .update({ permissions: clean })
    .eq("workspace_id", workspace.id)
    .eq("user_id", userId)
    .in("role", ["editor", "viewer"])
    .select("id");
  if (error || !data?.length) return { ok: false, message: "Couldn't change that." };
  await recordAudit({
    workspaceId: workspace.id,
    actorId: user.id,
    action: "permissions.changed",
    target: { type: "user", id: userId },
    metadata: Object.fromEntries(Object.entries(clean).map(([k, v]) => [k, v])),
  });
  revalidatePath("/settings");
  return { ok: true };
}
