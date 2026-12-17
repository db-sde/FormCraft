"use server";

import { carryListsAcross } from "@/domains/choice-lists/queries";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Json } from "@/lib/supabase/database.types";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { canAdmin, canEdit } from "@/domains/workspaces";
import { cannotCreate } from "@/domains/workspaces/status";
import type { WorkspaceSummary } from "@/domains/workspaces/queries";
import { recordAudit } from "@/domains/audit/record";
import { getWorkspacePlan } from "@/domains/billing";
import { PaymentConfig } from "@/domains/payments/config";
import {
  archiveSlug,
  archiveTitle,
  bookingTypeNames,
  carryAcross,
  itemsToCopy,
  moveErrorMessage,
  paymentName,
  turnedOffNames,
  type MoveResult,
} from "@/domains/forms/move";
import { endpointName } from "@/domains/trash";
import { appInfo } from "@/domains/connectors/catalog";
import { workspaceColour, workspaceInitials } from "@/domains/agencies";
import { loadCredential } from "@/domains/integrations/credentials";

/**
 * Move to workspace… (P1 spec 12, part B, screen kit-02). Only someone
 * who is an owner or admin of both workspaces of one agency sees it; the
 * database checks that again inside the move.
 */

const uuid = z.string().uuid();

export type MoveTarget = {
  id: string;
  name: string;
  /** The agency's own workspace ("your workspace"). */
  home: boolean;
  /** Its own verified custom domain, if any. */
  domain: string | null;
  /** Pictures or a brand theme only in this workspace, copied across. */
  copies: number;
  initials: string;
  colour: string;
};

export type MovePreview = {
  formTitle: string;
  sourceName: string;
  responses: number;
  /** The old workspace's custom domain, whose path will redirect. */
  sourceDomain: string | null;
  slug: string;
  appHost: string;
  turnedOff: string[];
  targets: MoveTarget[];
};

/** The other workspaces of the agency where the person is an admin too. */
function targetsFor(workspace: WorkspaceSummary, all: WorkspaceSummary[]) {
  if (!workspace.agencyId || !canAdmin(workspace.role) || workspace.archived) return [];
  return all.filter(
    (w) =>
      w.id !== workspace.id &&
      w.agencyId === workspace.agencyId &&
      w.kind !== "standard" &&
      !w.archived &&
      canAdmin(w.role),
  );
}

async function formHere(
  supabase: Awaited<ReturnType<typeof getCurrentWorkspace>>["supabase"],
  formId: string,
  workspaceId: string,
) {
  const { data } = await supabase
    .from("forms")
    .select("id, title, slug, payment_config, archived_at")
    .eq("id", formId)
    .eq("workspace_id", workspaceId)
    .is("deleted_at", null)
    .maybeSingle();
  return data;
}

const firstDomain = (rows: { workspace_id: string; hostname: string }[], id: string) =>
  rows.find((d) => d.workspace_id === id)?.hostname ?? null;

/** What the dialog says before the move. */
export async function moveFormPreviewAction(
  formId: string,
): Promise<{ ok: true; preview: MovePreview } | { ok: false; message: string }> {
  if (!uuid.safeParse(formId).success) return { ok: false, message: "Form not found." };
  const { supabase, workspace, workspaces } = await getCurrentWorkspace();
  const targets = targetsFor(workspace, workspaces);
  if (!targets.length) {
    return { ok: false, message: "There's no other workspace you can move it to." };
  }
  const form = await formHere(supabase, formId, workspace.id);
  if (!form) return { ok: false, message: "Form not found." };
  const admin = createAdminClient();
  const [
    { count },
    { data: domains },
    { data: draft },
    hooks,
    connectors,
    lookups,
    sheets,
    capi,
  ] = await Promise.all([
    admin
      .from("responses")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId),
    admin
      .from("custom_domains")
      .select("workspace_id, hostname, verified_at")
      .in("workspace_id", [workspace.id, ...targets.map((t) => t.id)])
      .eq("status", "verified")
      .order("verified_at"),
    admin
      .from("form_versions")
      .select("schema")
      .eq("form_id", formId)
      .eq("status", "draft")
      .maybeSingle(),
    admin
      .from("webhook_endpoints")
      .select("kind, url, config")
      .eq("form_id", formId)
      .eq("enabled", true),
    admin
      .from("connector_links")
      .select("provider")
      .eq("form_id", formId)
      .eq("enabled", true),
    admin.from("form_lookups").select("name").eq("form_id", formId).eq("enabled", true),
    admin.from("sheets_connections").select("id").eq("form_id", formId).limit(1),
    admin
      .from("meta_capi_settings")
      .select("form_id")
      .eq("form_id", formId)
      .eq("enabled", true),
  ]);
  const turnedOff = [
    ...(sheets.data?.length ? ["Google Sheets"] : []),
    ...(paymentName(form.payment_config) ? [paymentName(form.payment_config)!] : []),
    ...(hooks.data ?? []).map((h) => endpointName(h)),
    ...(connectors.data ?? []).map((c) => appInfo(c.provider)?.label ?? c.provider),
    ...(lookups.data ?? []).map((l) => `Data lookup “${l.name}”`),
    ...(capi.data?.length ? ["Meta Conversions API"] : []),
    ...(draft ? await bookingTypeNames(admin, draft.schema, workspace.id) : []),
  ];
  const rows = domains ?? [];
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  return {
    ok: true,
    preview: {
      formTitle: form.title,
      sourceName: workspace.name,
      responses: count ?? 0,
      sourceDomain: firstDomain(rows, workspace.id),
      slug: form.slug,
      appHost: appUrl.replace(/^https?:\/\//, "").replace(/\/$/, ""),
      turnedOff: [...new Set(turnedOff)],
      targets: await Promise.all(
        targets.map(async (t) => {
          const copy = draft
            ? await itemsToCopy(admin, draft, workspace.id, t.id)
            : { urls: [], themeId: null };
          return {
            id: t.id,
            name: t.name,
            home: t.kind === "agency_home",
            initials: workspaceInitials(t.name),
            colour: workspaceColour(t.id),
            domain: firstDomain(rows, t.id),
            copies: copy.urls.length + (copy.themeId ? 1 : 0),
          };
        }),
      ),
    },
  };
}

/** Moves the form (and, unless left behind, its responses). */
export async function moveFormAction(
  formId: string,
  targetId: string,
  leaveResponses: boolean,
): Promise<
  | { ok: true; targetName: string; archiveFormId: string | null; turnedOff: string[] }
  | { ok: false; message: string }
> {
  if (!uuid.safeParse(formId).success || !uuid.safeParse(targetId).success) {
    return { ok: false, message: "Form not found." };
  }
  const { supabase, user, workspace, workspaces } = await getCurrentWorkspace();
  const target = targetsFor(workspace, workspaces).find((w) => w.id === targetId);
  if (!target) return { ok: false, message: moveErrorMessage("bad_target") };
  if (cannotCreate(target)) return { ok: false, message: cannotCreate(target)! };
  const form = await formHere(supabase, formId, workspace.id);
  if (!form) return { ok: false, message: "Form not found." };

  const admin = createAdminClient();
  const { data: draft } = await admin
    .from("form_versions")
    .select("schema")
    .eq("form_id", formId)
    .eq("status", "draft")
    .maybeSingle();
  const bookings = draft ? await bookingTypeNames(admin, draft.schema, workspace.id) : [];
  const { data, error } = await admin.rpc("move_form", {
    p_form: formId,
    p_target: targetId,
    p_actor: user.id,
    p_leave_responses: Boolean(leaveResponses),
    p_app_url: process.env.NEXT_PUBLIC_APP_URL ?? "",
    p_archive_slug: archiveSlug(form.slug),
    p_archive_title: archiveTitle(form.title),
  });
  if (error || !data) return { ok: false, message: moveErrorMessage(error?.message) };
  const result = data as unknown as MoveResult;
  const turnedOff = [
    ...turnedOffNames(result, paymentName(form.payment_config)),
    ...bookings,
  ];
  await admin
    .from("forms")
    .update({ reconnect_after_restore: turnedOff })
    .eq("id", formId);
  // Pictures and a brand theme only the old workspace had come along.
  await carryAcross(admin, formId, workspace.id, targetId, user.id).catch(() => 0);
  // And its lists for dependent dropdowns (P3 spec 57); sheet lists paused.
  await carryListsAcross(admin, formId, workspace.id, targetId, user.id).catch(() => 0);

  for (const [ws, other] of [
    [workspace.id, target.name],
    [targetId, workspace.name],
  ]) {
    await recordAudit({
      workspaceId: ws,
      actorId: user.id,
      action: "form.moved",
      target: { type: "form", id: formId },
      metadata: {
        from: workspace.name,
        to: target.name,
        other,
        responsesLeftBehind: result.responses_left,
        archiveFormId: result.archive_form_id,
      },
    });
  }
  revalidatePath("/dashboard");
  return {
    ok: true,
    targetName: target.name,
    archiveFormId: result.archive_form_id,
    turnedOff,
  };
}

/** Payments a move turned off, back on in the new workspace (its own
 * Stripe or Razorpay account takes them). */
export async function turnPaymentsBackOnAction(
  formId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!uuid.safeParse(formId).success) return { ok: false, message: "Form not found." };
  const { supabase, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role))
    return { ok: false, message: "You have view-only access." };
  const { data: form } = await supabase
    .from("forms")
    .select("moved_from, payment_config")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  const stash = (form?.moved_from as { payment_config?: unknown } | null)?.payment_config;
  const config = PaymentConfig.safeParse(stash);
  if (!form || !config.success) return { ok: false, message: "Nothing to turn back on." };
  const { entitlements } = await getWorkspacePlan(supabase, workspace.id);
  if (!entitlements.payments) {
    return { ok: false, message: "Payments aren't on this workspace's plan." };
  }
  const admin = createAdminClient();
  const credential = await loadCredential(
    admin,
    workspace.id,
    config.data.provider,
  ).catch(() => null);
  if (!credential) {
    return {
      ok: false,
      message: `Connect ${paymentName(stash)} in this workspace's settings first.`,
    };
  }
  // The note keeps where it came from; the stash goes.
  const note = { ...(form.moved_from as Record<string, unknown>) };
  delete note.payment_config;
  const { error } = await admin
    .from("forms")
    .update({ payment_config: config.data, moved_from: note as Json })
    .eq("id", formId)
    .eq("workspace_id", workspace.id);
  if (error) return { ok: false, message: "Couldn't turn payments on. Try again." };
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true };
}
