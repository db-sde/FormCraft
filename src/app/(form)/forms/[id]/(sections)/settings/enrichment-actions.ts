"use server";

import { revalidatePath } from "next/cache";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { canAdmin, canEdit } from "@/domains/workspaces";
import { hasPermission } from "@/domains/workspaces/permissions";
import { recordAudit } from "@/domains/audit/record";
import { rateLimit } from "@/domains/abuse/limit";
import { EntitlementError, requireFeature } from "@/domains/billing/entitlements";
import { getLatestSchema } from "@/domains/responses/dashboard";
import {
  EnrichmentSettings,
  isProvider,
  settingsProblem,
} from "@/domains/enrichment/settings";
import { connectKey, removeKey } from "@/domains/enrichment/manage";
import { PROVIDER_INFO } from "@/domains/enrichment/providers";
import type { Json } from "@/lib/supabase/database.types";

type Result = { ok: true } | { ok: false; message: string };

/** An editor who may publish this form (as the other form settings). */
async function formEditor(formId: string) {
  const { supabase, workspace, user } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) return null;
  if (!(await hasPermission(supabase, workspace.id, "publish"))) return null;
  const { data: form } = await supabase
    .from("forms")
    .select("id")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .maybeSingle();
  return form ? { supabase, workspace, user } : null;
}

/**
 * Saves a form's lead enrichment (P3 spec 59). Turning it on needs the
 * plan (Pro and up), an email question, and a connected key when a
 * provider is chosen. The server checks it all; nothing from the page is
 * trusted.
 */
export async function saveEnrichmentSettingsAction(
  formId: string,
  input: unknown,
): Promise<Result> {
  const ctx = await formEditor(formId);
  if (!ctx) return { ok: false, message: "You don't have permission to change this." };
  const parsed = EnrichmentSettings.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the settings.",
    };
  const settings = parsed.data;
  if (settings.on) {
    try {
      await requireFeature(ctx.supabase, ctx.workspace.id, "lead_enrichment");
    } catch (error) {
      if (error instanceof EntitlementError) return { ok: false, message: error.message };
      throw error;
    }
  }
  const schema = await getLatestSchema(ctx.supabase, formId);
  const problem = settingsProblem(settings, schema);
  if (problem) return { ok: false, message: problem };
  // The monthly limit is the workspace's (every form shares it), and it
  // spends the owner's provider credits: admins or members who manage
  // integrations change it.
  const { data: ws } = await ctx.supabase
    .from("workspaces")
    .select("enrichment_monthly_limit")
    .eq("id", ctx.workspace.id)
    .maybeSingle();
  const limitBefore = ws?.enrichment_monthly_limit ?? null;
  const limitChanged = limitBefore !== settings.monthlyLimit;
  if (limitChanged && !(await mayManageKeys(ctx)))
    return {
      ok: false,
      message:
        "Only admins and members who manage integrations can change the monthly lookup limit.",
    };
  if (settings.on && isProvider(settings.source)) {
    const { data: keys } = await ctx.supabase.rpc("connector_status", {
      p_workspace_id: ctx.workspace.id,
    });
    if (
      !(keys ?? []).some(
        (k) =>
          k.provider === settings.source && k.user_id === null && k.status !== "revoked",
      )
    )
      return {
        ok: false,
        message: `Connect ${PROVIDER_INFO[settings.source].label} first, or use the free website reader.`,
      };
  }
  const { data, error } = await ctx.supabase
    .from("forms")
    .update({ enrichment: settings as unknown as Json })
    .eq("id", formId)
    .eq("workspace_id", ctx.workspace.id)
    .is("deleted_at", null)
    .select("id");
  if (error || !data?.length) return { ok: false, message: "Couldn't save that." };
  if (limitChanged) {
    const { error: limitError } = await createAdminClient()
      .from("workspaces")
      .update({ enrichment_monthly_limit: settings.monthlyLimit })
      .eq("id", ctx.workspace.id);
    if (limitError) return { ok: false, message: "Couldn't save the monthly limit." };
  }
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "enrichment.settings_changed",
    target: { type: "form", id: formId },
    metadata: {
      on: settings.on,
      source: settings.source,
      limit: settings.monthlyLimit,
      ...(limitChanged ? { limit_before: limitBefore } : {}),
      wait: settings.wait ? settings.waitSeconds : 0,
    },
  });
  revalidatePath(`/forms/${formId}`, "layout");
  return { ok: true };
}

type Editor = NonNullable<Awaited<ReturnType<typeof formEditor>>>;

async function mayManageKeys(ctx: Editor) {
  return (
    canAdmin(ctx.workspace.role) ||
    (await hasPermission(ctx.supabase, ctx.workspace.id, "manage_integrations"))
  );
}

/** Admins and members who may manage integrations connect keys. */
async function keyManager(formId: string) {
  const ctx = await formEditor(formId);
  if (!ctx) return null;
  return (await mayManageKeys(ctx)) ? ctx : null;
}

/**
 * Connects an Apollo, People Data Labs or Hunter key: tried with one
 * lookup of haikuform.com, then kept encrypted. Only its last four
 * characters ever come back.
 */
export async function connectEnrichmentKeyAction(
  formId: string,
  provider: string,
  key: string,
): Promise<{ ok: true; ending: string } | { ok: false; message: string }> {
  const ctx = await keyManager(formId);
  if (!ctx)
    return {
      ok: false,
      message: "You need permission to manage integrations to do this.",
    };
  if (!isProvider(provider)) return { ok: false, message: "Pick a provider." };
  try {
    await requireFeature(ctx.supabase, ctx.workspace.id, "lead_enrichment");
  } catch (error) {
    if (error instanceof EntitlementError) return { ok: false, message: error.message };
    throw error;
  }
  if (!(await rateLimit(`enrichment-key:${ctx.user.id}`, 10, 10 * 60_000)).allowed)
    return { ok: false, message: "Too many tries. Wait a few minutes, then try again." };
  const result = await connectKey(createAdminClient(), {
    workspaceId: ctx.workspace.id,
    userId: ctx.user.id,
    provider,
    key: typeof key === "string" ? key.slice(0, 400) : "",
  });
  if (!result.ok) return result;
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "enrichment.key_connected",
    target: { type: "form", id: formId },
    metadata: { provider },
  });
  revalidatePath(`/forms/${formId}/settings`);
  return { ok: true, ending: result.ending };
}

export async function removeEnrichmentKeyAction(
  formId: string,
  provider: string,
): Promise<Result> {
  const ctx = await keyManager(formId);
  if (!ctx)
    return {
      ok: false,
      message: "You need permission to manage integrations to do this.",
    };
  if (!isProvider(provider)) return { ok: false, message: "Pick a provider." };
  await removeKey(createAdminClient(), ctx.workspace.id, provider);
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "enrichment.key_removed",
    target: { type: "form", id: formId },
    metadata: { provider },
  });
  revalidatePath(`/forms/${formId}/settings`);
  return { ok: true };
}
