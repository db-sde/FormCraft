"use server";

import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { canEdit } from "@/domains/workspaces";
import { recordAudit } from "@/domains/audit/record";
import { getWorkspacePlan } from "@/domains/billing";
import { parseFormSchema } from "@/domains/forms/schema/validate";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  addComment,
  deleteComment,
  deleteSnapshot,
  listComments,
  listMyMentions,
  listSnapshots,
  markMentionsRead,
  nameSnapshot,
  readSnapshot,
  resolveThread,
  restoreSnapshot,
  workspaceMembers,
  type CommentItem,
  type MentionItem,
  type SnapshotItem,
} from "@/domains/coedit/server";
import { keptDaysText } from "@/domains/coedit/rules";

/**
 * Co-editing in the builder (P3 spec 50): version history (every plan)
 * and comments (Pro and up). The form must be this workspace's; history
 * changes need edit rights, comments comment rights (editors, and
 * viewers the workspace lets comment).
 */

type Fail = { ok: false; message: string };
const fail = (message: string): Fail => ({ ok: false, message });
const uuid = z.string().uuid();
const SessionId = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
const COMMENTS_GATE = "Comments are on Pro and up.";

async function memberFor(formId: string) {
  if (!uuid.safeParse(formId).success) return null;
  const ctx = await getCurrentWorkspace();
  const { data: form } = await ctx.supabase
    .from("forms")
    .select("id, title")
    .eq("id", formId)
    .eq("workspace_id", ctx.workspace.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!form) return null;
  return { ...ctx, form, admin: createAdminClient() };
}

async function editorFor(formId: string) {
  const ctx = await memberFor(formId);
  return ctx && canEdit(ctx.workspace.role) ? ctx : null;
}

async function commenterFor(formId: string) {
  const ctx = await memberFor(formId);
  if (!ctx) return { ctx: null, message: "Form not found." };
  const [{ entitlements }, { data: allowed }] = await Promise.all([
    getWorkspacePlan(ctx.supabase, ctx.workspace.id),
    ctx.supabase.rpc("has_permission", {
      target_workspace_id: ctx.workspace.id,
      permission: "comment_forms",
    }),
  ]);
  if (!entitlements.co_editing) return { ctx: null, message: COMMENTS_GATE };
  if (!allowed) return { ctx: null, message: "You can view comments but not add them." };
  return { ctx, message: null };
}

// --- version history -------------------------------------------------------

export async function listHistoryAction(
  formId: string,
): Promise<
  { ok: true; versions: SnapshotItem[]; kept: string; draft: FormSchemaV1 | null } | Fail
> {
  const ctx = await editorFor(formId);
  if (!ctx) return fail("Only editors can see version history.");
  const [versions, plan, { data: draft }] = await Promise.all([
    listSnapshots(ctx.supabase, ctx.admin, formId),
    getWorkspacePlan(ctx.supabase, ctx.workspace.id),
    ctx.supabase
      .from("form_versions")
      .select("schema")
      .eq("form_id", formId)
      .eq("status", "draft")
      .maybeSingle(),
  ]);
  let current: FormSchemaV1 | null = null;
  try {
    current = draft ? parseFormSchema(draft.schema) : null;
  } catch {
    current = null;
  }
  return {
    ok: true,
    versions,
    kept: keptDaysText(plan.entitlements.version_history_days, plan.planName),
    draft: current,
  };
}

export async function readVersionAction(
  formId: string,
  snapshotId: string,
): Promise<{ ok: true; schema: FormSchemaV1 } | Fail> {
  const ctx = await editorFor(formId);
  if (!ctx || !uuid.safeParse(snapshotId).success) return fail("Version not found.");
  const schema = await readSnapshot(ctx.supabase, formId, snapshotId);
  return schema ? { ok: true, schema } : fail("Version not found.");
}

export async function nameVersionAction(
  formId: string,
  snapshotId: string,
  name: string,
): Promise<{ ok: true } | Fail> {
  const ctx = await editorFor(formId);
  if (!ctx || !uuid.safeParse(snapshotId).success) return fail("Version not found.");
  const clean = name.trim();
  if (clean.length > 80) return fail("Keep the name under 80 characters.");
  const done = await nameSnapshot(ctx.admin, {
    formId,
    snapshotId,
    name: clean || null,
    userId: ctx.user.id,
  });
  return done ? { ok: true } : fail("Version not found.");
}

export async function deleteVersionAction(
  formId: string,
  snapshotId: string,
): Promise<{ ok: true } | Fail> {
  const ctx = await editorFor(formId);
  if (!ctx || !uuid.safeParse(snapshotId).success) return fail("Version not found.");
  const done = await deleteSnapshot(ctx.admin, { formId, snapshotId });
  if (!done) return fail("Version not found.");
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "form_history.deleted",
    target: { type: "form", id: formId },
    metadata: { version_id: snapshotId },
  });
  return { ok: true };
}

export async function restoreVersionAction(
  formId: string,
  input: { snapshotId: string; draftVersionId: string; sessionId: string },
): Promise<{ ok: true; revision: number; schema: FormSchemaV1 } | Fail> {
  const ctx = await editorFor(formId);
  if (
    !ctx ||
    !uuid.safeParse(input.snapshotId).success ||
    !uuid.safeParse(input.draftVersionId).success ||
    !SessionId.safeParse(input.sessionId).success
  ) {
    return fail("Version not found.");
  }
  const result = await restoreSnapshot(ctx.admin, ctx.supabase, {
    formId,
    workspaceId: ctx.workspace.id,
    draftVersionId: input.draftVersionId,
    snapshotId: input.snapshotId,
    userId: ctx.user.id,
    sessionId: input.sessionId,
  });
  if (!result.ok) return result;
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "form_history.restored",
    target: { type: "form", id: formId },
    metadata: { version_id: input.snapshotId, before_restore_id: result.beforeId },
  });
  const schema = await readSnapshot(ctx.supabase, formId, input.snapshotId);
  if (!schema) return fail("Version not found.");
  return { ok: true, revision: result.revision, schema };
}

// --- comments --------------------------------------------------------------

export type CommentsBundle = {
  comments: CommentItem[];
  members: { userId: string; name: string }[];
  me: string;
  canComment: boolean;
  gate: string | null;
};

export async function listCommentsAction(
  formId: string,
): Promise<({ ok: true } & CommentsBundle) | Fail> {
  const ctx = await memberFor(formId);
  if (!ctx) return fail("Form not found.");
  const { entitlements } = await getWorkspacePlan(ctx.supabase, ctx.workspace.id);
  if (!entitlements.co_editing) {
    return {
      ok: true,
      comments: [],
      members: [],
      me: ctx.user.id,
      canComment: false,
      gate: COMMENTS_GATE,
    };
  }
  const [comments, members, { data: allowed }] = await Promise.all([
    listComments(ctx.supabase, ctx.admin, formId),
    workspaceMembers(ctx.admin, ctx.workspace.id),
    ctx.supabase.rpc("has_permission", {
      target_workspace_id: ctx.workspace.id,
      permission: "comment_forms",
    }),
  ]);
  return {
    ok: true,
    comments,
    members: members.map((m) => ({ userId: m.userId, name: m.name })),
    me: ctx.user.id,
    canComment: Boolean(allowed),
    gate: null,
  };
}

export async function addCommentAction(
  formId: string,
  input: { target: string; parentId: string | null; body: string },
): Promise<{ ok: true; id: string } | Fail> {
  const { ctx, message } = await commenterFor(formId);
  if (!ctx) return fail(message ?? "Form not found.");
  if (input.parentId && !uuid.safeParse(input.parentId).success) {
    return fail("That thread is gone.");
  }
  const result = await addComment(ctx.admin, {
    workspaceId: ctx.workspace.id,
    formId,
    userId: ctx.user.id,
    target: input.target,
    parentId: input.parentId,
    body: input.body,
  });
  return result.ok ? { ok: true, id: result.id } : result;
}

export async function resolveCommentAction(
  formId: string,
  commentId: string,
  resolved: boolean,
): Promise<{ ok: true } | Fail> {
  const { ctx, message } = await commenterFor(formId);
  if (!ctx) return fail(message ?? "Form not found.");
  if (!uuid.safeParse(commentId).success) return fail("That thread is gone.");
  const done = await resolveThread(ctx.admin, {
    formId,
    commentId,
    userId: ctx.user.id,
    resolved,
  });
  return done ? { ok: true } : fail("That thread is gone.");
}

export async function deleteCommentAction(
  formId: string,
  commentId: string,
): Promise<{ ok: true } | Fail> {
  const { ctx, message } = await commenterFor(formId);
  if (!ctx) return fail(message ?? "Form not found.");
  if (!uuid.safeParse(commentId).success) return fail("That comment is gone.");
  const done = await deleteComment(ctx.admin, { formId, commentId, userId: ctx.user.id });
  return done ? { ok: true } : fail("Only the person who wrote a comment can delete it.");
}

// --- the bell ----------------------------------------------------------------

export async function myMentionsAction(): Promise<{ ok: true; mentions: MentionItem[] }> {
  const ctx = await getCurrentWorkspace();
  const mentions = await listMyMentions(
    ctx.supabase,
    createAdminClient(),
    ctx.workspace.id,
    ctx.user.id,
  );
  return { ok: true, mentions };
}

export async function markMentionsReadAction(ids: string[]): Promise<{ ok: true }> {
  const ctx = await getCurrentWorkspace();
  const clean = ids.filter((id) => uuid.safeParse(id).success).slice(0, 100);
  await markMentionsRead(createAdminClient(), ctx.user.id, clean);
  return { ok: true };
}
