"use server";

import { revalidatePath } from "next/cache";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { canEdit } from "@/domains/workspaces";
import { hasPermission } from "@/domains/workspaces/permissions";
import { recordAudit } from "@/domains/audit/record";
import { rateLimit } from "@/domains/abuse/limit";
import {
  runEnrichmentNow,
  startEnrichment,
  workspaceLimit,
} from "@/domains/enrichment/engine";
import {
  isProvider,
  LOOKUPS_AGAIN_PER_HOUR,
  monthKey,
  pausedText,
  readSettings,
} from "@/domains/enrichment/settings";

type Result = { ok: true; status: string } | { ok: false; message: string };

/**
 * "Look up again" on a response (P3 spec 59): skips the cache and
 * counts as a lookup; 10 an hour per member. The response is found with
 * the member's own client first (RLS), so nobody can look up another
 * workspace's response.
 */
export async function lookUpAgainAction(
  formId: string,
  responseId: string,
): Promise<Result> {
  const { supabase, workspace, user } = await getCurrentWorkspace();
  if (
    !canEdit(workspace.role) ||
    !(await hasPermission(supabase, workspace.id, "view_responses"))
  )
    return { ok: false, message: "You don't have permission to do this." };
  const { data: response } = await supabase
    .from("responses")
    .select("id, form_id, forms!inner(workspace_id, enrichment)")
    .eq("id", responseId)
    .eq("form_id", formId)
    .eq("forms.workspace_id", workspace.id)
    .maybeSingle();
  if (!response) return { ok: false, message: "Response not found." };
  if (
    !(await rateLimit(`enrichment-again:${user.id}`, LOOKUPS_AGAIN_PER_HOUR, 3_600_000))
      .allowed
  )
    return {
      ok: false,
      message: `You can look up ${LOOKUPS_AGAIN_PER_HOUR} companies again an hour. Try again later.`,
    };
  const admin = createAdminClient();
  // At the month's limit a provider lookup can't happen: said now, and
  // the company already found stays as it is.
  const source = readSettings(
    (response.forms as { enrichment: unknown } | null)?.enrichment,
  ).source;
  if (isProvider(source)) {
    const [limit, { data: usage }] = await Promise.all([
      workspaceLimit(admin, workspace.id),
      admin
        .from("enrichment_usage")
        .select("provider_lookups")
        .eq("workspace_id", workspace.id)
        .eq("month", monthKey(Date.now()))
        .maybeSingle(),
    ]);
    if ((usage?.provider_lookups ?? 0) >= limit)
      return { ok: false, message: pausedText(limit, Date.now()) };
  }
  const started = await startEnrichment(admin, responseId, { refresh: true });
  if (!started)
    return {
      ok: false,
      message: "Lead enrichment is off for this form, or not on your plan.",
    };
  const row =
    started.status === "pending"
      ? await runEnrichmentNow(admin, responseId, 15_000)
      : null;
  await recordAudit({
    workspaceId: workspace.id,
    actorId: user.id,
    action: "enrichment.looked_up_again",
    target: { type: "response", id: responseId },
  });
  revalidatePath(`/forms/${formId}/responses/${responseId}`);
  return { ok: true, status: row?.status ?? started.status };
}
