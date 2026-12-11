"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/domains/audit";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { notOnPlanMessage } from "@/domains/billing/entitlements";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import {
  canManageWhiteLabel,
  contrastRatio,
  isOwnImage,
  MIN_CONTRAST,
  nearestPassing,
  toJson,
  WhiteLabelInput,
  type WhiteLabel,
} from "@/domains/white-label";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";

type Result =
  { ok: true } | { ok: false; message: string; field?: string; suggestion?: string };

/**
 * Saves a workspace's white-label settings (P1 spec 3). Only the agency's
 * team may: an owner or admin of the agency's own workspace, or an
 * admin who is in a client workspace through the agency. Client users
 * (members of a client workspace in their own right) never can, and the
 * plan must include white-label. The column itself only takes writes
 * from the server (migration 117).
 */
export async function saveWhiteLabelAction(input: unknown): Promise<Result> {
  const { user, workspace } = await getCurrentWorkspace();
  if (!canManageWhiteLabel(workspace)) {
    return { ok: false, message: "Only the agency's admins can change white-label." };
  }
  const admin = createAdminClient();
  const plan = await getWorkspacePlan(admin, workspace.id);
  if (!plan.entitlements.white_label) {
    return { ok: false, message: notOnPlanMessage("white_label") };
  }
  if (!(await hitRateLimit(admin, `white-label:${user.id}`, 60, 3_600_000)).allowed) {
    return { ok: false, message: "That's a lot of changes. Try again in a while." };
  }
  const parsed = WhiteLabelInput.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      message: issue?.message ?? "Check the settings.",
      field: issue?.path.join("."),
    };
  }
  const value = parsed.data as WhiteLabel;
  const primary = value.colours.primary.toUpperCase();
  const text = "#FFFFFF";
  if (contrastRatio(primary, text) < MIN_CONTRAST) {
    const suggestion = nearestPassing(primary, text);
    return {
      ok: false,
      field: "colours.primary",
      message: `White text on ${primary} is ${contrastRatio(primary, text).toFixed(1)} : 1, below 4.5 : 1. ${suggestion} is the nearest colour that passes.`,
      suggestion,
    };
  }
  // Images: this workspace's own uploads, or the agency's own workspace's
  // (settings copied into a new client keep pointing there).
  const homeId = workspace.agencyId
    ? (
        await admin
          .from("agencies")
          .select("home_workspace_id")
          .eq("id", workspace.agencyId)
          .maybeSingle()
      ).data?.home_workspace_id
    : null;
  for (const [field, url] of [
    ["markUrl", value.markUrl],
    ["logoUrl", value.logoUrl],
  ] as const) {
    if (url && !isOwnImage(url, workspace.id) && !(homeId && isOwnImage(url, homeId))) {
      return { ok: false, field, message: "Upload the image again." };
    }
  }
  const saved: WhiteLabel = {
    ...value,
    colours: { primary, primaryText: text },
    // Only an agency's own workspace hands its settings to new clients.
    applyToNewClients:
      workspace.kind === "agency_home" ? value.applyToNewClients === true : undefined,
  };
  const { error } = await admin
    .from("workspaces")
    .update({ white_label: toJson(saved) })
    .eq("id", workspace.id);
  if (error) return { ok: false, message: "Couldn't save. Please try again." };
  await audit(admin, {
    workspaceId: workspace.id,
    actorId: user.id,
    action: "workspace.white_label_changed",
    target: { type: "workspace", id: workspace.id },
    metadata: { enabled: saved.enabled, product_name: saved.productName },
  });
  revalidatePath("/settings");
  return { ok: true };
}
