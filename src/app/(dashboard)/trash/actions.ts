"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { optionsOverLimit } from "@/domains/limits/server";
import { recordAudit } from "@/domains/audit/record";
import type { AuditAction } from "@/domains/audit/log";
import { canEdit } from "@/domains/workspaces";
import {
  deleteTrashItemForever,
  findTrashItem,
  listTrash,
  restoreTrashItem,
  trashSummary,
  type RestoreResult,
  type TrashItem,
} from "@/domains/trash";

const Id = z.string().uuid();

/** Who may act on Trash: an editor or admin of a workspace that isn't
 * read-only. Which items they see is row-level security's call. */
async function trashContext() {
  const ctx = await getCurrentWorkspace();
  if (!canEdit(ctx.workspace.role)) return null;
  if (ctx.workspace.status === "suspended") return null;
  return ctx;
}

const RESTORED: Record<TrashItem["kind"], AuditAction> = {
  form: "form.restored_from_trash",
  folder: "folder.restored",
  responses: "response.restored",
};
const DELETED_FOREVER: Record<TrashItem["kind"], AuditAction> = {
  form: "form.deleted_forever",
  folder: "folder.deleted_forever",
  responses: "response.deleted_forever",
};

function refresh() {
  revalidatePath("/trash");
  revalidatePath("/dashboard");
}

/** Restores an item. Responses whose form is in Trash too answer
 * `form_in_trash` until asked again `withForm`. */
export async function restoreTrashItemAction(
  itemId: string,
  withForm = false,
): Promise<RestoreResult> {
  const ctx = await trashContext();
  if (!ctx || !Id.safeParse(itemId).success)
    return { ok: false, code: "error", message: "It's no longer in Trash." };
  const item = await findTrashItem(ctx.supabase, ctx.workspace.id, itemId);
  if (!item) return { ok: false, code: "error", message: "It's no longer in Trash." };
  try {
    const result = await restoreTrashItem(createAdminClient(), item.id, {
      withForm: withForm === true,
    });
    if (result.ok) {
      await recordAudit({
        workspaceId: ctx.workspace.id,
        actorId: ctx.user.id,
        action: RESTORED[item.kind],
        target: {
          type: item.kind === "folder" ? "folder" : "form",
          id: item.kind === "folder" ? item.folderId! : item.formId!,
        },
        metadata: {
          name: item.name,
          responses: result.responseCount,
          integrationsOff: result.reconnect.length,
        },
      });
      refresh();
      if (result.formId) revalidatePath(`/forms/${result.formId}/responses`);
      // Restored responses take their places again, even with no room:
      // say which options are now over their limit (P2 spec 12).
      if (result.formId && result.kind === "responses") {
        const overLimit = await optionsOverLimit(
          createAdminClient(),
          result.formId,
        ).catch(() => []);
        if (overLimit.length) return { ...result, overLimit };
      }
    }
    return result;
  } catch {
    return {
      ok: false,
      code: "error",
      message: "Couldn't restore it. Please try again.",
    };
  }
}

/** Deletes one item for good, with its files. */
export async function deleteTrashItemForeverAction(
  itemId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const ctx = await trashContext();
  if (!ctx || !Id.safeParse(itemId).success)
    return { ok: false, message: "It's no longer in Trash." };
  const item = await findTrashItem(ctx.supabase, ctx.workspace.id, itemId);
  if (!item) return { ok: false, message: "It's no longer in Trash." };
  try {
    await deleteTrashItemForever(createAdminClient(), item.id);
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.user.id,
      action: DELETED_FOREVER[item.kind],
      target: {
        type: item.kind === "folder" ? "folder" : "form",
        id: item.kind === "folder" ? item.folderId! : item.formId!,
      },
      metadata: { name: item.name, responses: item.responseCount },
    });
    refresh();
    return { ok: true };
  } catch {
    return { ok: false, message: "Couldn't delete it. Please try again." };
  }
}

/** Empties what the caller sees in Trash: all of it for an admin, their
 * own deletes for an editor. */
export async function emptyTrashAction(): Promise<
  { ok: true; deleted: number } | { ok: false; message: string }
> {
  const ctx = await trashContext();
  if (!ctx) return { ok: false, message: "You can't empty Trash here." };
  const items = await listTrash(ctx.supabase, ctx.workspace.id);
  const admin = createAdminClient();
  let deleted = 0;
  try {
    for (const item of items) {
      await deleteTrashItemForever(admin, item.id);
      deleted += 1;
    }
  } catch {
    refresh();
    return { ok: false, message: "Couldn't empty all of Trash. Please try again." };
  } finally {
    if (deleted) {
      await recordAudit({
        workspaceId: ctx.workspace.id,
        actorId: ctx.user.id,
        action: "trash.emptied",
        metadata: { items: deleted, summary: trashSummary(items.slice(0, deleted)) },
      });
    }
  }
  refresh();
  return { ok: true, deleted };
}
