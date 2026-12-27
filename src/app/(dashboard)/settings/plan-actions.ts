"use server";

import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { canAdmin } from "@/domains/workspaces";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseFormSchema } from "@/domains/forms/schema";
import { getUsage, getWorkspacePlan, resolveEntitlements } from "@/domains/billing";
import {
  PLAN_ENTITLEMENTS,
  PLAN_NAMES,
  PUBLIC_PLAN_IDS,
} from "@/domains/billing/catalog";
import { downgradeImpact } from "@/domains/billing/downgrade";
import { agencyOf, agencySlots } from "@/domains/agencies";
import { effectiveWhiteLabel } from "@/domains/white-label";

/** Asks Haikuform staff to move this workspace to another plan, bigger
 * or smaller (owners and admins). The database checks the role and the
 * plan again, allows one open request at a time (bug list HF-14), and
 * tells staff by alert; they change the plan through an approved request. */
export async function requestUpgradeAction(
  planId: string,
  note: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const parsed = z
    .object({
      planId: z.enum(PUBLIC_PLAN_IDS),
      note: z.string().max(1000),
    })
    .safeParse({ planId, note });
  if (!parsed.success) return { ok: false, message: "Choose a plan." };
  const { supabase, workspace } = await getCurrentWorkspace();
  if (!canAdmin(workspace.role))
    return { ok: false, message: "Only the owner and admins can change the plan." };
  const { data, error } = await supabase.rpc("request_plan_upgrade", {
    p_workspace_id: workspace.id,
    p_plan_id: parsed.data.planId,
    p_note: parsed.data.note,
  });
  const result = data as { ok: boolean; code?: string } | null;
  if (error || !result) return { ok: false, message: "Couldn't send it. Try again." };
  if (!result.ok) {
    return {
      ok: false,
      message:
        result.code === "already_requested"
          ? "You've already asked for a plan change. Withdraw it to ask for another."
          : result.code === "invalid"
            ? "Choose a plan other than the one you're on."
            : "Couldn't send it. Try again.",
    };
  }
  revalidatePath("/settings");
  return { ok: true };
}

/** Withdraws the open plan request (owners and admins). */
export async function withdrawPlanRequestAction(): Promise<
  { ok: true } | { ok: false; message: string }
> {
  const { supabase, workspace } = await getCurrentWorkspace();
  if (!canAdmin(workspace.role))
    return { ok: false, message: "Only the owner and admins can change the plan." };
  const { data, error } = await supabase.rpc("withdraw_plan_request", {
    p_workspace_id: workspace.id,
  });
  if (error) return { ok: false, message: "Couldn't withdraw it. Try again." };
  revalidatePath("/settings");
  return data ? { ok: true } : { ok: false, message: "There's no request to withdraw." };
}

/** What stops working on a smaller plan (bug list HF-13): live forms
 * using features it lacks, members, client workspaces and storage over
 * its limits. Owners and admins. */
function readSchema(raw: unknown): FormSchemaV1 {
  try {
    return parseFormSchema(raw);
  } catch {
    return raw as FormSchemaV1;
  }
}

export async function downgradeImpactAction(
  planId: string,
): Promise<{ ok: true; lines: string[] } | { ok: false; message: string }> {
  const id = z.enum(PUBLIC_PLAN_IDS).safeParse(planId);
  if (!id.success) return { ok: false, message: "Choose a plan." };
  const { supabase, workspace } = await getCurrentWorkspace();
  if (!canAdmin(workspace.role))
    return { ok: false, message: "Only the owner and admins can change the plan." };
  const admin = createAdminClient();
  const [{ data: planRow }, usage, live, agency, now, white, portal] = await Promise.all([
    supabase.from("plans").select("name, entitlements").eq("id", id.data).maybeSingle(),
    getUsage(supabase, workspace.id),
    supabase
      .from("form_versions")
      .select("schema, forms!inner(title, workspace_id, deleted_at)")
      .eq("status", "published")
      .eq("forms.workspace_id", workspace.id)
      .is("forms.deleted_at", null)
      .limit(500),
    workspace.agencyId ? agencyOf(admin, workspace.id) : null,
    // The plan in force, trial and overrides included (round-three
    // retest: an Agency trial was told nothing stops on Starter).
    getWorkspacePlan(supabase, workspace.id),
    effectiveWhiteLabel(admin, workspace.id).catch(() => null),
    admin
      .from("portal_settings")
      .select("enabled")
      .eq("workspace_id", workspace.id)
      .maybeSingle(),
  ]);
  const clients =
    agency?.kind === "agency_home"
      ? (await agencySlots(admin, agency.agency.id)).used
      : 0;
  const lines = downgradeImpact(
    {
      planName: planRow?.name ?? PLAN_NAMES[id.data],
      // A published version that no longer parses (an older shape) is
      // checked as stored rather than failing the whole list.
      liveForms: (live.data ?? []).map((v) => ({
        title: (v.forms as unknown as { title: string }).title,
        schema: readSchema(v.schema),
      })),
      members: usage.members,
      storageMb: usage.storageMb,
      clientWorkspaces: clients,
      current: now.entitlements,
      whiteLabel: white !== null,
      portal: portal.data?.enabled === true && now.entitlements.respondent_portal,
    },
    resolveEntitlements(planRow?.entitlements ?? PLAN_ENTITLEMENTS[id.data], null),
  );
  return { ok: true, lines };
}

/** Email branding (Starter and up): colour, logo, footer and sender name
 * on respondent, owner, rule and booking emails. Owners and admins. */
export async function saveEmailBrandingAction(
  input: unknown,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { EmailBranding } = await import("@/domains/notifications/branding");
  const { isOwnUpload } = await import("@/domains/forms/seo");
  const { planBlocks } = await import("@/domains/billing/entitlements");
  const parsed = EmailBranding.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        "Use a colour like #e05d36, a footer under 300 characters and a sender name under 60 (no < > @ , ;).",
    };
  }
  const { supabase, workspace } = await getCurrentWorkspace();
  if (!canAdmin(workspace.role))
    return { ok: false, message: "Only the owner and admins can change this." };
  const branding = Object.fromEntries(
    Object.entries(parsed.data).filter(([, v]) => v !== undefined && v !== ""),
  );
  if (Object.keys(branding).length > 0) {
    const blocked = await planBlocks(supabase, workspace.id, "email_templates");
    if (blocked) return { ok: false, message: blocked };
  }
  if (parsed.data.logoUrl && !isOwnUpload(parsed.data.logoUrl, workspace.id)) {
    return {
      ok: false,
      message: "Upload the logo here rather than linking to another site.",
    };
  }
  const { error } = await supabase
    .from("workspaces")
    .update({ email_branding: branding })
    .eq("id", workspace.id);
  if (error) return { ok: false, message: "Couldn't save that." };
  return { ok: true };
}
