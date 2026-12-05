"use server";

import { revalidatePath } from "next/cache";
import { deleteResponse } from "@/domains/responses";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordAudit } from "@/domains/audit/record";
import { canEdit } from "@/domains/workspaces/team";
import { notifyFormOwnerOfCompletedResponse } from "@/domains/notifications";
import { emailEvent, logResponseEvent } from "@/domains/responses/timeline";

/**
 * Authorization is RLS: the DELETE only matches a row whose parent
 * form belongs to a workspace the caller can edit (see "responses:
 * editors can delete via form", migration 28) — an id for
 * someone else's response simply deletes zero rows rather than
 * erroring, same pattern used by the draft-save action.
 */
export async function deleteResponseAction(
  formId: string,
  responseId: string,
): Promise<{ ok: boolean }> {
  const { supabase, user, workspace } = await getCurrentWorkspace();

  try {
    const deleted = await deleteResponse(supabase, responseId, createAdminClient());
    // Recorded either way (foundations §4): a refused delete is worth
    // knowing about too.
    await recordAudit({
      workspaceId: workspace.id,
      actorId: user.id,
      action: "response.deleted",
      target: { type: "response", id: responseId },
      metadata: { formId },
      outcome: deleted ? "succeeded" : "denied",
    });
    if (!deleted) return { ok: false };
    revalidatePath(`/forms/${formId}/responses`);
    return { ok: true };
  } catch {
    await recordAudit({
      workspaceId: workspace.id,
      actorId: user.id,
      action: "response.deleted",
      target: { type: "response", id: responseId },
      metadata: { formId },
      outcome: "failed",
    });
    return { ok: false };
  }
}

/** Most notification emails one "Resend notifications" sends. */
const MAX_RESEND = 25;

/**
 * "Resend notifications" on the responses table (other screens §1):
 * sends the form owner's new-response email again for the ticked
 * completed responses, through the same path as a live submission (its
 * quota and template). Only an editor of the form's workspace; the ids
 * are read back through row-level security first.
 */
export async function resendNotificationsAction(
  formId: string,
  responseIds: string[],
): Promise<{ ok: boolean; sent: number; failed: number; message?: string }> {
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role) || workspace.status === "suspended") {
    return { ok: false, sent: 0, failed: 0, message: "You can't resend emails here." };
  }
  if (responseIds.length === 0 || responseIds.length > MAX_RESEND) {
    return {
      ok: false,
      sent: 0,
      failed: 0,
      message: `Choose up to ${MAX_RESEND} responses at a time.`,
    };
  }
  const { data } = await supabase
    .from("responses")
    .select("id, forms!inner(workspace_id)")
    .eq("form_id", formId)
    .eq("forms.workspace_id", workspace.id)
    .eq("status", "completed")
    .in("id", responseIds);
  const ids = (data ?? []).map((r) => r.id);
  if (ids.length === 0) return { ok: false, sent: 0, failed: 0 };

  const admin = createAdminClient();
  let sent = 0;
  let failed = 0;
  let reason: string | undefined;
  for (const id of ids) {
    const result = await notifyFormOwnerOfCompletedResponse(admin, formId, id);
    // On the response's timeline, like the first try (and so email
    // health sees it went).
    const event = emailEvent(result);
    if (event) {
      await logResponseEvent(admin, {
        responseId: id,
        kind: "email_owner",
        outcome: event.outcome,
        detail: { ...(event.reason ? { reason: event.reason } : {}), resent: true },
        actorId: user.id,
      });
    }
    if (result.sent) sent += 1;
    else {
      failed += 1;
      reason = result.reason;
    }
  }
  return {
    ok: sent > 0,
    sent,
    failed,
    message:
      reason === "disabled"
        ? "Response emails are off for this form."
        : reason === "no_api_key"
          ? "Email sending isn't set up."
          : reason === "deferred"
            ? "This month's emails are used up, so they'll be in the daily summary."
            : undefined,
  };
}
