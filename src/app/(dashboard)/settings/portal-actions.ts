"use server";

import { revalidatePath } from "next/cache";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordAudit } from "@/domains/audit/record";
import { canAdmin } from "@/domains/workspaces";
import { getWorkspacePlan } from "@/domains/billing";
import { notOnPlanMessage } from "@/domains/billing/entitlements";
import { savePortal, signEveryoneOut } from "@/domains/portal/manage";

type Result = { ok: true; message?: string } | { ok: false; message: string };

const ADMINS_ONLY = {
  ok: false as const,
  message: "Only the owner and admins can do this.",
};

/** Respondent portal settings and forms (P3 spec 31), owners and admins only. */
export async function savePortalAction(input: {
  settings: unknown;
  forms: unknown;
}): Promise<Result> {
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!canAdmin(workspace.role)) return ADMINS_ONLY;
  const { entitlements } = await getWorkspacePlan(supabase, workspace.id);
  const result = await savePortal(
    createAdminClient(),
    workspace.id,
    input,
    entitlements.respondent_portal,
  );
  if (!result.ok) return result;
  const base = { workspaceId: workspace.id, actorId: user.id };
  await recordAudit({ ...base, action: "portal.saved" });
  if (result.turnedOn) await recordAudit({ ...base, action: "portal.turned_on" });
  if (result.turnedOff) await recordAudit({ ...base, action: "portal.turned_off" });
  if (result.formsChanged) await recordAudit({ ...base, action: "portal.forms_changed" });
  revalidatePath("/settings");
  return { ok: true, message: result.turnedOn ? "Saved. The portal is live." : "Saved." };
}

/** "Sign everyone out": ends every open portal session. */
export async function signEveryoneOutAction(): Promise<Result> {
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!canAdmin(workspace.role)) return ADMINS_ONLY;
  // A plan without the portal has nothing to sign out of (HF-110).
  const { entitlements } = await getWorkspacePlan(supabase, workspace.id);
  if (!entitlements.respondent_portal)
    return { ok: false, message: notOnPlanMessage("respondent_portal") };
  const ended = await signEveryoneOut(createAdminClient(), workspace.id);
  await recordAudit({
    workspaceId: workspace.id,
    actorId: user.id,
    action: "portal.signed_everyone_out",
    metadata: { sessions: ended },
  });
  revalidatePath("/settings");
  return {
    ok: true,
    message: ended === 1 ? "Signed out 1 session." : `Signed out ${ended} sessions.`,
  };
}
