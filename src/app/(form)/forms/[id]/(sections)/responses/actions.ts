"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordAudit } from "@/domains/audit/record";
import { canEdit } from "@/domains/workspaces/team";
import {
  dispatchOwnerEmails,
  getNotificationsEnabled,
  requeueOwnerEmails,
} from "@/domains/notifications";
import { actorName, trashResponses } from "@/domains/trash";
import { clearTestResponses } from "@/domains/testing/responses";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import {
  RECALCULATE_EVERY_MS,
  recalculateOutcomes,
} from "@/domains/quiz/outcome-results";

/**
 * Moves a response to Trash (P1 spec 11), for 30 days. Only an editor
 * of the workspace; `trashResponses` checks the form is the workspace's
 * and the response the form's — any other id moves nothing.
 */
export async function deleteResponseAction(
  formId: string,
  responseId: string,
): Promise<{ ok: boolean }> {
  const { user, workspace } = await getCurrentWorkspace();
  const ids = z.string().uuid().array().length(2).safeParse([formId, responseId]);
  const allowed = canEdit(workspace.role) && workspace.status !== "suspended";

  try {
    const result =
      ids.success && allowed
        ? await trashResponses(createAdminClient(), {
            workspaceId: workspace.id,
            formId,
            responseIds: [responseId],
            actor: { userId: user.id, name: actorName(user) },
          })
        : null;
    const deleted = result?.ok === true && result.count > 0;
    // Recorded either way (foundations §4): a refused delete is worth
    // knowing about too.
    await recordAudit({
      workspaceId: workspace.id,
      actorId: user.id,
      action: "response.deleted",
      target: { type: "response", id: responseId },
      metadata: { formId, ...(deleted ? { trashItemId: result.itemId } : {}) },
      outcome: deleted ? "succeeded" : "denied",
    });
    if (!deleted) return { ok: false };
    revalidatePath(`/forms/${formId}/responses`);
    revalidatePath("/trash");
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
  const { supabase, workspace } = await getCurrentWorkspace();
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
  if (!(await getNotificationsEnabled(admin, formId))) {
    return {
      ok: false,
      sent: 0,
      failed: 0,
      message: "Response emails are off for this form.",
    };
  }
  // Back in the queue (emails that went stay sent), then out now; what
  // still fails is retried by the email job.
  await requeueOwnerEmails(admin, ids);
  let sent = 0;
  let failed = 0;
  let deferred = 0;
  for (const id of ids) {
    const r = await dispatchOwnerEmails(admin, { responseId: id });
    sent += r.sent;
    failed += r.failed + r.retrying + r.suppressed;
    deferred += r.deferred;
  }
  return {
    ok: sent > 0,
    sent,
    failed,
    message: !process.env.RESEND_API_KEY
      ? "Email sending isn't set up."
      : deferred
        ? "This month's emails are used up, so they'll be in the daily summary."
        : failed
          ? "The email service refused it. It's tried again in a few minutes."
          : undefined,
  };
}

/**
 * "Clear test responses" (P3 spec 55): every test response of the form,
 * deleted for good with its files, never through Trash. Only an editor;
 * the form is read back through row-level security first.
 */
export async function clearTestResponsesAction(
  formId: string,
): Promise<
  { ok: true; deleted: number; finished: number } | { ok: false; message: string }
> {
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!z.string().uuid().safeParse(formId).success || !canEdit(workspace.role))
    return { ok: false, message: "You have view-only access." };
  const { data: form } = await supabase
    .from("forms")
    .select("id")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!form) return { ok: false, message: "That form isn't in this workspace." };
  try {
    const { deleted, finished } = await clearTestResponses(createAdminClient(), formId);
    await recordAudit({
      workspaceId: workspace.id,
      actorId: user.id,
      action: "form.test_responses_cleared",
      target: { type: "form", id: formId },
      metadata: { deleted },
      outcome: "succeeded",
    });
    revalidatePath(`/forms/${formId}/responses`);
    return { ok: true, deleted, finished };
  } catch {
    return { ok: false, message: "Couldn't clear them. Please try again." };
  }
}

/**
 * "Recalculate outcomes" (P3 spec 56): rescoring the form's responses
 * with the live form's points, in batches of 500. Only an editor, once
 * an hour per form; logged. Integrations aren't sent again.
 */
export async function recalculateOutcomesAction(
  formId: string,
): Promise<{ ok: true; updated: number } | { ok: false; message: string }> {
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!z.string().uuid().safeParse(formId).success || !canEdit(workspace.role))
    return { ok: false, message: "You have view-only access." };
  const { data: form } = await supabase
    .from("forms")
    .select("id")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!form) return { ok: false, message: "That form isn't in this workspace." };
  const admin = createAdminClient();
  const limit = await hitRateLimit(
    admin,
    `recalculate-outcomes:${formId}`,
    1,
    RECALCULATE_EVERY_MS,
  );
  if (!limit.allowed)
    return {
      ok: false,
      message: "Outcomes were recalculated in the last hour. Try again later.",
    };
  try {
    const { updated } = await recalculateOutcomes(admin, formId);
    await recordAudit({
      workspaceId: workspace.id,
      actorId: user.id,
      action: "form.outcomes_recalculated",
      target: { type: "form", id: formId },
      metadata: { updated },
      outcome: "succeeded",
    });
    revalidatePath(`/forms/${formId}/responses`);
    return { ok: true, updated };
  } catch {
    return { ok: false, message: "Couldn't recalculate them. Please try again." };
  }
}
