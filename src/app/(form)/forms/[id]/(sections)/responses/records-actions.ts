"use server";

import { readEditSettings } from "@/domains/responses/edit-settings";
import { revalidatePath } from "next/cache";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { canEdit } from "@/domains/workspaces";
import { hasPermission } from "@/domains/workspaces/permissions";
import {
  addComment,
  isReviewStatus,
  markSeen,
  MAX_COMMENT_LENGTH,
  replayAttempt,
  responseInForm,
  setAssignee,
  setReviewStatus,
  setStarred,
  type ResponseComment,
} from "@/domains/responses/records";
import { dispatchDueDeliveries } from "@/domains/webhooks";
import { dispatchDueSheetsSyncs } from "@/domains/sheets";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { logResponseEvent } from "@/domains/responses/timeline";
import "@/domains/connectors/registry";
import { dispatchConnectorJobs, replayJob } from "@/domains/connectors/framework";
import { audit } from "@/domains/audit/log";
import { correctAnswer } from "@/domains/responses/corrections";
import { getResponseDetail } from "@/domains/responses/dashboard";
import { currentRequestId } from "@/lib/http/request-id";
import { planBlocks } from "@/domains/billing/entitlements";
import { editLinkUrl, issueEditLink, stopEdits } from "@/domains/responses/edits";
import { customDomainOf } from "@/domains/domains/custom-domains";
import { appBaseUrlFor } from "@/domains/white-label/app-host";

type Result = { ok: true } | { ok: false; message: string };

const NOT_ALLOWED = "You don't have permission to change this response.";

/** Editors and up who can see responses, on a response of this form in
 * their workspace. */
async function authorize(formId: string, responseId: string) {
  const { supabase, workspace, user } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) return null;
  if (!(await hasPermission(supabase, workspace.id, "view_responses"))) return null;
  if (!(await responseInForm(supabase, workspace.id, formId, responseId))) return null;
  return { supabase, workspace, user };
}

function refresh(formId: string, responseId: string) {
  revalidatePath(`/forms/${formId}/responses`);
  revalidatePath(`/forms/${formId}/responses/${responseId}`);
}

export async function setReviewStatusAction(
  formId: string,
  responseId: string,
  status: string,
): Promise<Result> {
  if (!isReviewStatus(status)) return { ok: false, message: "Pick a status." };
  const auth = await authorize(formId, responseId);
  if (!auth) return { ok: false, message: NOT_ALLOWED };
  const blocked = await planBlocks(auth.supabase, auth.workspace.id, "response_workflow");
  if (blocked) return { ok: false, message: blocked };
  const ok = await setReviewStatus(createAdminClient(), {
    responseId,
    status,
    actorId: auth.user.id,
  });
  if (!ok) return { ok: false, message: "Couldn't change the status. Please try again." };
  refresh(formId, responseId);
  return { ok: true };
}

/** Stars or unstars a response (the phone inbox, P1-7): editors and up,
 * on every plan. */
export async function setStarredAction(
  formId: string,
  responseId: string,
  starred: boolean,
): Promise<Result> {
  const auth = await authorize(formId, responseId);
  if (!auth) return { ok: false, message: NOT_ALLOWED };
  const ok = await setStarred(createAdminClient(), {
    responseId,
    starred: starred === true,
  });
  if (!ok) return { ok: false, message: "Couldn't change the star. Please try again." };
  refresh(formId, responseId);
  return { ok: true };
}

/**
 * The response was opened, so it's no longer new (P1-7). Anyone who may
 * read the form's responses counts, viewers too: "new" means nobody on
 * the team has looked yet. Sent from the page once it shows, so a link
 * prefetch never marks anything.
 */
export async function markSeenAction(
  formId: string,
  responseId: string,
): Promise<Result> {
  const { supabase, workspace } = await getCurrentWorkspace();
  if (!(await hasPermission(supabase, workspace.id, "view_responses")))
    return { ok: false, message: NOT_ALLOWED };
  if (!(await responseInForm(supabase, workspace.id, formId, responseId)))
    return { ok: false, message: NOT_ALLOWED };
  if (!(await markSeen(createAdminClient(), responseId)))
    return { ok: false, message: "Couldn't update it." };
  revalidatePath(`/forms/${formId}/responses`);
  return { ok: true };
}

export async function setAssigneeAction(
  formId: string,
  responseId: string,
  assigneeId: string | null,
): Promise<Result> {
  const auth = await authorize(formId, responseId);
  if (!auth) return { ok: false, message: NOT_ALLOWED };
  const blocked = await planBlocks(auth.supabase, auth.workspace.id, "response_workflow");
  if (blocked) return { ok: false, message: blocked };
  const ok = await setAssignee(createAdminClient(), {
    workspaceId: auth.workspace.id,
    responseId,
    assigneeId: assigneeId || null,
    actorId: auth.user.id,
  });
  if (!ok)
    return { ok: false, message: "Couldn't assign it. Pick someone on this team." };
  refresh(formId, responseId);
  return { ok: true };
}

export async function addCommentAction(
  formId: string,
  responseId: string,
  body: string,
): Promise<{ ok: true; comment: ResponseComment } | { ok: false; message: string }> {
  const text = body.trim();
  if (!text) return { ok: false, message: "Write a comment first." };
  if (text.length > MAX_COMMENT_LENGTH) {
    return { ok: false, message: `Keep it under ${MAX_COMMENT_LENGTH} characters.` };
  }
  const auth = await authorize(formId, responseId);
  if (!auth) return { ok: false, message: NOT_ALLOWED };
  const blocked = await planBlocks(auth.supabase, auth.workspace.id, "response_workflow");
  if (blocked) return { ok: false, message: blocked };
  const admin = createAdminClient();
  if (!(await hitRateLimit(admin, `comment:${auth.user.id}`, 30, 60_000)).allowed) {
    return { ok: false, message: "Too many comments at once. Wait a minute." };
  }
  const comment = await addComment(admin, {
    responseId,
    body: text,
    authorId: auth.user.id,
  });
  if (!comment)
    return { ok: false, message: "Couldn't save the comment. Please try again." };
  refresh(formId, responseId);
  return { ok: true, comment };
}

/** Sends a failed webhook or Sheets attempt again. Needs the right to
 * manage integrations as well. */
export async function replayAttemptAction(
  formId: string,
  responseId: string,
  target: string,
  attemptId: string,
): Promise<Result> {
  if (target !== "webhook" && target !== "sheets" && target !== "connector") {
    return { ok: false, message: "Only webhook and Sheets attempts can be sent again." };
  }
  const auth = await authorize(formId, responseId);
  if (
    !auth ||
    !(await hasPermission(auth.supabase, auth.workspace.id, "manage_integrations"))
  ) {
    return { ok: false, message: "You don't have permission to resend integrations." };
  }
  const admin = createAdminClient();
  if (target === "connector") {
    // A connector job of this response (or of its booking): the same
    // row and idempotency key go back in the queue.
    const { data: job } = await admin
      .from("connector_jobs")
      .select("id, response_id, bookings(response_id)")
      .eq("id", attemptId)
      .maybeSingle();
    const owner =
      job?.response_id ??
      (job?.bookings as { response_id: string | null } | null)?.response_id;
    if (!job || owner !== responseId)
      return { ok: false, message: "That attempt isn't this response's." };
    if (!(await replayJob(admin, attemptId)))
      return {
        ok: false,
        message:
          "That attempt can't be sent again. If the app was disconnected, reconnect it first.",
      };
    await logResponseEvent(admin, {
      responseId,
      kind: "replay",
      actorId: auth.user.id,
      detail: { target: "connector", attempt: attemptId },
    });
    await dispatchConnectorJobs(admin, { responseId }).catch(() => null);
    refresh(formId, responseId);
    return { ok: true };
  }
  const queued = await replayAttempt(admin, {
    target,
    id: attemptId,
    responseId,
    actorId: auth.user.id,
  });
  if (!queued)
    return { ok: false, message: "That attempt isn't waiting to be sent again." };
  try {
    if (target === "webhook") await dispatchDueDeliveries(admin, { responseId });
    else await dispatchDueSheetsSyncs(admin, { responseId });
  } catch {
    // Still queued: the scheduled sweep sends it.
  }
  refresh(formId, responseId);
  return { ok: true };
}

/**
 * Corrects one submitted answer (roadmap #55): needs "Correct submitted
 * answers" on top of seeing responses; the question comes from the
 * version the response was served, never from the browser.
 */
export async function correctAnswerAction(
  formId: string,
  responseId: string,
  questionId: string,
  value: unknown,
  reason: string,
): Promise<Result> {
  const auth = await authorize(formId, responseId);
  if (!auth) return { ok: false, message: NOT_ALLOWED };
  const blocked = await planBlocks(
    auth.supabase,
    auth.workspace.id,
    "submission_editing",
  );
  if (blocked) return { ok: false, message: blocked };
  if (!(await hasPermission(auth.supabase, auth.workspace.id, "edit_responses"))) {
    await audit(createAdminClient(), {
      workspaceId: auth.workspace.id,
      actorId: auth.user.id,
      action: "response.answer_corrected",
      target: { type: "response", id: responseId },
      metadata: { questionId: questionId.slice(0, 80) },
      outcome: "denied",
    });
    return { ok: false, message: "You don't have permission to correct answers." };
  }
  const admin = createAdminClient();
  const limit = await hitRateLimit(
    admin,
    `correct-answer:${auth.user.id}`,
    60,
    60 * 60 * 1000,
  );
  if (!limit.allowed) {
    return {
      ok: false,
      message: "Too many corrections in a short time. Try again later.",
    };
  }
  const detail = await getResponseDetail(auth.supabase, responseId);
  const question = detail?.answers.find((a) => a.questionId === questionId)?.question;
  if (!detail || detail.formId !== formId || !question) {
    return { ok: false, message: "That question isn't part of this response." };
  }
  const result = await correctAnswer(admin, {
    responseId,
    question,
    value,
    reason,
    actorId: auth.user.id,
    requestId: await currentRequestId(),
  });
  await audit(admin, {
    workspaceId: auth.workspace.id,
    actorId: auth.user.id,
    action: "response.answer_corrected",
    target: { type: "response", id: responseId },
    metadata: { questionId: question.id, formId },
    reason,
    outcome: result.ok ? "succeeded" : "failed",
  });
  if (!result.ok) return result;
  refresh(formId, responseId);
  return { ok: true };
}

/**
 * A new edit link for one response (P2 spec 6). Only its hash is kept,
 * so the old one can't be shown again: this one replaces it, within the
 * window the first had. Shown once to the member, to pass on.
 */
export async function newEditLinkAction(
  formId: string,
  responseId: string,
): Promise<
  { ok: true; url: string; expiresAt: string | null } | { ok: false; message: string }
> {
  const auth = await authorize(formId, responseId);
  if (!auth) return { ok: false, message: NOT_ALLOWED };
  if (!(await hasPermission(auth.supabase, auth.workspace.id, "edit_responses"))) {
    return { ok: false, message: "You don't have permission to change this response." };
  }
  const admin = createAdminClient();
  if (await editsUsedUp(admin, formId, responseId)) {
    return {
      ok: false,
      message:
        "They've used all their edits, so a new link wouldn't let them change anything.",
    };
  }
  const limit = await hitRateLimit(
    admin,
    `edit-link:${auth.user.id}`,
    30,
    60 * 60 * 1000,
  );
  if (!limit.allowed) return { ok: false, message: "Too many links in a short time." };
  const issued = await issueEditLink(admin, responseId, { force: true });
  if (!issued) {
    return {
      ok: false,
      message:
        "This response can't get a link: edits are off for the form, or its time to edit has passed.",
    };
  }
  const domain = await customDomainOf(admin, auth.workspace.id).catch(() => null);
  const origin = domain
    ? `https://${domain}`
    : await appBaseUrlFor(admin, auth.workspace.id);
  await audit(admin, {
    workspaceId: auth.workspace.id,
    actorId: auth.user.id,
    action: "response.edit_link_reissued",
    target: { type: "response", id: responseId },
    metadata: {},
  });
  refresh(formId, responseId);
  return {
    ok: true,
    url: editLinkUrl(origin, issued.token),
    expiresAt: issued.expiresAt,
  };
}

/** "Stop edits" for one response: its link stops working. */
export async function stopEditsAction(
  formId: string,
  responseId: string,
): Promise<Result> {
  const auth = await authorize(formId, responseId);
  if (!auth) return { ok: false, message: NOT_ALLOWED };
  if (!(await hasPermission(auth.supabase, auth.workspace.id, "edit_responses"))) {
    return { ok: false, message: "You don't have permission to change this response." };
  }
  const admin = createAdminClient();
  await stopEdits(admin, responseId);
  await audit(admin, {
    workspaceId: auth.workspace.id,
    actorId: auth.user.id,
    action: "response.edits_stopped",
    target: { type: "response", id: responseId },
    metadata: {},
  });
  refresh(formId, responseId);
  return { ok: true };
}

/** Every edit the form allows is used (bug list HF-85). */
async function editsUsedUp(
  admin: ReturnType<typeof createAdminClient>,
  formId: string,
  responseId: string,
): Promise<boolean> {
  const { data } = await admin
    .from("responses")
    .select("edit_count, forms!inner(response_edits)")
    .eq("id", responseId)
    .eq("form_id", formId)
    .maybeSingle();
  const max = readEditSettings(
    (data?.forms as { response_edits: unknown } | undefined)?.response_edits,
  )?.maxEdits;
  return max !== undefined && (data?.edit_count ?? 0) >= max;
}
