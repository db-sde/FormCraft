import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { removeTrashedResponseFiles, removeUploadFiles } from "@/domains/uploads/cleanup";
import { appInfo } from "@/domains/connectors/catalog";
import { queueTrashEvents, type TrashEvent } from "./events";
import {
  DAY_MS,
  daysLeft,
  MAX_TRASH_RESPONSES,
  PURGE_BATCH,
  TRASH_DAYS,
  type TrashActor,
  type TrashItem,
  type TrashKind,
} from "./shared";

type Client = SupabaseClient<Database>;

/**
 * Trash (P1 spec 11). Deleted forms, folders and responses wait here for
 * 30 days, then the daily job deletes them for good. Forms and folders
 * stay in their tables with `deleted_at` set (RLS hides them from every
 * member); responses move to `trashed_responses` with everything that
 * hangs off them, so no count, export, chart or duplicate check sees
 * them. Every function here takes the service-role client: callers
 * check who may do it first (see `findTrashItem`).
 */

/** The name Trash shows for a person: their full name, else their email. */
export function actorName(user: {
  email?: string | null;
  user_metadata?: Record<string, unknown> | null;
}): string {
  const full = user.user_metadata?.full_name;
  return (
    typeof full === "string" && full.trim() ? full.trim() : (user.email ?? "")
  ).slice(0, 200);
}

type ItemRow = Database["public"]["Tables"]["trash_items"]["Row"];

const ITEM_COLUMNS =
  "id, workspace_id, kind, form_id, folder_id, name, item_count, form_ids, deleted_by, deleted_by_name, deleted_at";

function toItem(row: ItemRow, now: Date): TrashItem {
  return {
    id: row.id,
    kind: row.kind as TrashKind,
    formId: row.form_id,
    folderId: row.folder_id,
    name: row.name,
    responseCount: row.item_count,
    formCount: row.form_ids.length,
    deletedBy: row.deleted_by,
    deletedByName: row.deleted_by_name,
    deletedAt: row.deleted_at,
    daysLeft: daysLeft(row.deleted_at, now),
  };
}

/** What the caller may see in the workspace's Trash, soonest to go
 * first. Row-level security decides: admins see it all, editors their
 * own deletes, viewers nothing. Takes the caller's own client. */
export async function listTrash(
  supabase: Client,
  workspaceId: string,
  now: Date = new Date(),
): Promise<TrashItem[]> {
  const { data, error } = await supabase
    .from("trash_items")
    .select(ITEM_COLUMNS)
    .eq("workspace_id", workspaceId)
    .order("deleted_at", { ascending: true })
    .limit(1000);
  if (error) throw error;
  return (data ?? []).map((r) => toItem(r as ItemRow, now));
}

/** How many items the caller sees, for the sidebar. */
export async function trashCount(supabase: Client, workspaceId: string): Promise<number> {
  const { count, error } = await supabase
    .from("trash_items")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId);
  if (error) return 0;
  return count ?? 0;
}

/** One item, if the caller may see it (their own client, so RLS
 * decides), in the given workspace. */
export async function findTrashItem(
  supabase: Client,
  workspaceId: string,
  itemId: string,
): Promise<TrashItem | null> {
  const { data } = await supabase
    .from("trash_items")
    .select(ITEM_COLUMNS)
    .eq("id", itemId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  return data ? toItem(data as ItemRow, new Date()) : null;
}

async function responseCount(admin: Client, formIds: string[]): Promise<number> {
  if (formIds.length === 0) return 0;
  const { count } = await admin
    .from("responses")
    .select("id", { count: "exact", head: true })
    .in("form_id", formIds);
  return count ?? 0;
}

/** Takes the form offline: its published version is archived, so the
 * link says "This form isn't available" at once. */
async function takeOffline(admin: Client, formIds: string[]) {
  if (formIds.length === 0) return;
  const { error } = await admin
    .from("form_versions")
    .update({ status: "archived" })
    .in("form_id", formIds)
    .eq("status", "published");
  if (error) throw error;
}

export type TrashResult =
  { ok: true; itemId: string; name: string } | { ok: false; message: string };

/** Moves a form to Trash with everything in it. */
export async function trashForm(
  admin: Client,
  input: { workspaceId: string; formId: string; actor: TrashActor },
): Promise<TrashResult> {
  const { data: form } = await admin
    .from("forms")
    .select("id, title")
    .eq("id", input.formId)
    .eq("workspace_id", input.workspaceId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!form) return { ok: false, message: "Form not found." };

  await takeOffline(admin, [form.id]);
  const deletedAt = new Date().toISOString();
  const { error } = await admin
    .from("forms")
    .update({ deleted_at: deletedAt, deleted_by: input.actor.userId })
    .eq("id", form.id)
    .is("deleted_at", null);
  if (error) throw error;
  const { data: item, error: itemError } = await admin
    .from("trash_items")
    .insert({
      workspace_id: input.workspaceId,
      kind: "form",
      form_id: form.id,
      name: form.title.slice(0, 300),
      item_count: await responseCount(admin, [form.id]),
      deleted_by: input.actor.userId,
      deleted_by_name: input.actor.name || null,
      deleted_at: deletedAt,
    })
    .select("id")
    .single();
  if (itemError) throw itemError;
  await queueTrashEvents(admin, [
    { type: "form.deleted", formId: form.id, key: item.id },
  ]);
  return { ok: true, itemId: item.id, name: form.title };
}

/** Moves a folder to Trash with the forms in it. */
export async function trashFolder(
  admin: Client,
  input: { workspaceId: string; folderId: string; actor: TrashActor },
): Promise<TrashResult> {
  const { data: folder } = await admin
    .from("folders")
    .select("id, name")
    .eq("id", input.folderId)
    .eq("workspace_id", input.workspaceId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!folder) return { ok: false, message: "Folder not found." };

  const { data: forms, error: formsError } = await admin
    .from("forms")
    .select("id")
    .eq("folder_id", folder.id)
    .is("deleted_at", null);
  if (formsError) throw formsError;
  const formIds = (forms ?? []).map((f) => f.id);

  await takeOffline(admin, formIds);
  const deletedAt = new Date().toISOString();
  const stamp = { deleted_at: deletedAt, deleted_by: input.actor.userId };
  if (formIds.length) {
    const { error } = await admin.from("forms").update(stamp).in("id", formIds);
    if (error) throw error;
  }
  const { error } = await admin.from("folders").update(stamp).eq("id", folder.id);
  if (error) throw error;
  const { data: item, error: itemError } = await admin
    .from("trash_items")
    .insert({
      workspace_id: input.workspaceId,
      kind: "folder",
      folder_id: folder.id,
      form_ids: formIds,
      name: folder.name.slice(0, 300),
      item_count: await responseCount(admin, formIds),
      deleted_by: input.actor.userId,
      deleted_by_name: input.actor.name || null,
      deleted_at: deletedAt,
    })
    .select("id")
    .single();
  if (itemError) throw itemError;
  await queueTrashEvents(
    admin,
    formIds.map((formId) => ({ type: "form.deleted" as const, formId, key: item.id })),
  );
  return { ok: true, itemId: item.id, name: folder.name };
}

/**
 * Moves a form's responses to Trash, as one item. Ids that aren't the
 * form's are left alone. Returns how many went.
 */
export async function trashResponses(
  admin: Client,
  input: {
    workspaceId: string;
    formId: string;
    responseIds: string[];
    actor: TrashActor;
  },
): Promise<{ ok: true; itemId: string; count: number } | { ok: false; message: string }> {
  if (input.responseIds.length > MAX_TRASH_RESPONSES) {
    return {
      ok: false,
      message: `Up to ${MAX_TRASH_RESPONSES.toLocaleString("en-IN")} responses go to Trash at a time.`,
    };
  }
  const { data: form } = await admin
    .from("forms")
    .select("id, title")
    .eq("id", input.formId)
    .eq("workspace_id", input.workspaceId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!form) return { ok: false, message: "Form not found." };

  const { data: item, error: itemError } = await admin
    .from("trash_items")
    .insert({
      workspace_id: input.workspaceId,
      kind: "responses",
      form_id: form.id,
      name: form.title.slice(0, 300),
      deleted_by: input.actor.userId,
      deleted_by_name: input.actor.name || null,
    })
    .select("id")
    .single();
  if (itemError) throw itemError;

  let count = 0;
  // Several calls, so one isn't too large for a statement.
  for (let i = 0; i < input.responseIds.length; i += 500) {
    const { data, error } = await admin.rpc("trash_responses", {
      p_item: item.id,
      p_ids: input.responseIds.slice(i, i + 500),
    });
    if (error) throw error;
    count += data ?? 0;
  }
  if (count === 0) {
    await admin.from("trash_items").delete().eq("id", item.id);
    return { ok: true, itemId: item.id, count: 0 };
  }

  const { data: moved } = await admin
    .from("trashed_responses")
    .select("response_id")
    .eq("trash_item_id", item.id)
    .limit(MAX_TRASH_RESPONSES);
  await queueTrashEvents(
    admin,
    (moved ?? []).map((r) => ({
      type: "response.deleted" as const,
      formId: form.id,
      responseId: r.response_id,
      key: item.id,
    })),
  );
  return { ok: true, itemId: item.id, count };
}

export type RestoreResult =
  | {
      ok: true;
      kind: TrashKind;
      name: string;
      /** The form to open (a form, or the responses' form). */
      formId: string | null;
      responseCount: number;
      /** Integrations turned off, to reconnect. */
      reconnect: string[];
      /** Options now past their limit (P2 spec 12). */
      overLimit?: { label: string; over: number }[];
    }
  | { ok: false; code: "form_in_trash"; message: string; formName: string }
  | { ok: false; code: "error"; message: string };

/** The names of a form's integrations, turned off for the restore. */
async function switchOffIntegrations(admin: Client, formId: string): Promise<string[]> {
  const names: string[] = [];
  const [hooks, sheets, connectors, capi] = await Promise.all([
    admin
      .from("webhook_endpoints")
      .update({ enabled: false })
      .eq("form_id", formId)
      .eq("enabled", true)
      .select("kind, url, config"),
    admin
      .from("sheets_connections")
      .update({ enabled: false })
      .eq("form_id", formId)
      .eq("enabled", true)
      .select("form_id"),
    admin
      .from("connector_links")
      .update({ enabled: false })
      .eq("form_id", formId)
      .eq("enabled", true)
      .select("provider"),
    admin
      .from("meta_capi_settings")
      .update({ enabled: false })
      .eq("form_id", formId)
      .eq("enabled", true)
      .select("form_id"),
  ]);
  for (const hook of hooks.data ?? []) names.push(endpointName(hook));
  if (sheets.data?.length) names.push("Google Sheets");
  for (const link of connectors.data ?? [])
    names.push(appInfo(link.provider)?.label ?? link.provider);
  if (capi.data?.length) names.push("Meta Conversions API");
  return [...new Set(names)];
}

const KIND_NAME: Record<string, string> = {
  webhook: "Webhook",
  slack: "Slack",
  zapier: "Zapier",
  make: "Make",
  hubspot: "HubSpot",
  n8n: "n8n",
};

export function endpointName(hook: { kind: string; url: string; config: Json }): string {
  const own = (hook.config as { name?: unknown } | null)?.name;
  const kind = KIND_NAME[hook.kind] ?? "Webhook";
  if (typeof own === "string" && own.trim()) return `${kind} “${own.trim()}”`;
  if (hook.kind !== "webhook") return kind;
  try {
    return `Webhook to ${new URL(hook.url).host}`;
  } catch {
    return kind;
  }
}

/** Brings forms back as unpublished drafts, integrations off. A form
 * whose folder is gone or still in Trash comes back at the top level. */
async function bringBackForms(
  admin: Client,
  formIds: string[],
  options: { keepFolder: boolean },
): Promise<string[]> {
  if (formIds.length === 0) return [];
  const { data: forms, error } = await admin
    .from("forms")
    .select("id, folder_id, folders(deleted_at)")
    .in("id", formIds);
  if (error) throw error;
  const reconnect: string[] = [];
  for (const form of forms ?? []) {
    const folder = form.folders as { deleted_at: string | null } | null;
    const names = await switchOffIntegrations(admin, form.id);
    reconnect.push(...names);
    const { error: updateError } = await admin
      .from("forms")
      .update({
        deleted_at: null,
        deleted_by: null,
        reconnect_after_restore: names,
        ...(options.keepFolder || (folder && folder.deleted_at === null)
          ? {}
          : { folder_id: null }),
      })
      .eq("id", form.id);
    if (updateError) throw updateError;
  }
  await queueTrashEvents(
    admin,
    formIds.map((formId) => ({
      type: "form.restored" as const,
      formId,
      key: new Date().toISOString(),
    })),
    { sendNow: true },
  );
  return [...new Set(reconnect)];
}

/** The Trash item that holds a form, if it's in Trash. */
async function itemHoldingForm(admin: Client, formId: string): Promise<ItemRow | null> {
  const { data: own } = await admin
    .from("trash_items")
    .select(ITEM_COLUMNS)
    .eq("kind", "form")
    .eq("form_id", formId)
    .maybeSingle();
  if (own) return own as ItemRow;
  const { data: inFolder } = await admin
    .from("trash_items")
    .select(ITEM_COLUMNS)
    .eq("kind", "folder")
    .contains("form_ids", [formId])
    .limit(1)
    .maybeSingle();
  return (inFolder as ItemRow | null) ?? null;
}

/**
 * Restores an item. Responses whose form is in Trash need the form back
 * too: without `withForm` this answers `form_in_trash` and changes
 * nothing.
 */
export async function restoreTrashItem(
  admin: Client,
  itemId: string,
  options: { withForm?: boolean } = {},
): Promise<RestoreResult> {
  const { data: row } = await admin
    .from("trash_items")
    .select(ITEM_COLUMNS)
    .eq("id", itemId)
    .maybeSingle();
  if (!row) return { ok: false, code: "error", message: "It's no longer in Trash." };
  const item = row as ItemRow;

  if (item.kind === "form") {
    const reconnect = await bringBackForms(admin, [item.form_id!], { keepFolder: false });
    await admin.from("trash_items").delete().eq("id", item.id);
    // A form restored alone leaves its folder's Trash item.
    await dropFromFolderItems(admin, [item.form_id!]);
    return {
      ok: true,
      kind: "form",
      name: item.name,
      formId: item.form_id,
      responseCount: item.item_count,
      reconnect,
    };
  }

  if (item.kind === "folder") {
    const { error } = await admin
      .from("folders")
      .update({ deleted_at: null, deleted_by: null })
      .eq("id", item.folder_id!);
    if (error) throw error;
    // Forms deleted on their own before the folder stay in Trash.
    const ids = await stillTrashed(admin, item.form_ids);
    const reconnect = await bringBackForms(admin, ids, { keepFolder: true });
    await admin.from("trash_items").delete().eq("id", item.id);
    return {
      ok: true,
      kind: "folder",
      name: item.name,
      formId: null,
      responseCount: item.item_count,
      reconnect,
    };
  }

  // Responses.
  const { data: form } = await admin
    .from("forms")
    .select("id, title, deleted_at")
    .eq("id", item.form_id!)
    .maybeSingle();
  if (!form) return { ok: false, code: "error", message: "Its form is gone." };
  let reconnect: string[] = [];
  if (form.deleted_at) {
    if (!options.withForm) {
      return {
        ok: false,
        code: "form_in_trash",
        formName: form.title,
        message: `${form.title} is in Trash too. Restore the form with its responses?`,
      };
    }
    const holder = await itemHoldingForm(admin, form.id);
    if (holder?.kind === "folder") {
      reconnect = await bringBackForms(admin, [form.id], { keepFolder: false });
      await dropFromFolderItems(admin, [form.id]);
    } else {
      reconnect = await bringBackForms(admin, [form.id], { keepFolder: false });
      if (holder) await admin.from("trash_items").delete().eq("id", holder.id);
    }
  }
  const { data: restoredIds } = await admin
    .from("trashed_responses")
    .select("response_id")
    .eq("trash_item_id", item.id)
    .limit(MAX_TRASH_RESPONSES);
  const { data: count, error } = await admin.rpc("restore_trashed_responses", {
    p_item: item.id,
  });
  if (error) throw error;
  await admin.from("trash_items").delete().eq("id", item.id);
  await queueTrashEvents(
    admin,
    (restoredIds ?? []).map((r) => ({
      type: "response.restored" as const,
      formId: form.id,
      responseId: r.response_id,
      key: item.id,
    })),
  );
  return {
    ok: true,
    kind: "responses",
    name: form.title,
    formId: form.id,
    responseCount: count ?? 0,
    reconnect,
  };
}

/** Which of these forms are still in Trash. */
async function stillTrashed(admin: Client, formIds: string[]): Promise<string[]> {
  if (formIds.length === 0) return [];
  const { data, error } = await admin
    .from("forms")
    .select("id")
    .in("id", formIds)
    .not("deleted_at", "is", null);
  if (error) throw error;
  return (data ?? []).map((f) => f.id);
}

/** Takes restored or purged forms out of their folder's Trash item. */
async function dropFromFolderItems(admin: Client, formIds: string[]) {
  for (const formId of formIds) {
    const { data } = await admin
      .from("trash_items")
      .select("id, form_ids")
      .eq("kind", "folder")
      .contains("form_ids", [formId]);
    for (const row of data ?? []) {
      await admin
        .from("trash_items")
        .update({ form_ids: row.form_ids.filter((id) => id !== formId) })
        .eq("id", row.id);
    }
  }
}

/** Deletes forms for good: their files, then the rows (responses,
 * answers, Trash items and the rest go with them). */
async function deleteFormsForGood(admin: Client, formIds: string[]) {
  if (formIds.length === 0) return;
  await removeUploadFiles(admin, { formIds });
  for (let i = 0; i < formIds.length; i += 100) {
    const { error } = await admin
      .from("forms")
      .delete()
      .in("id", formIds.slice(i, i + 100));
    if (error) throw error;
  }
}

/** Deletes an item for good, with its files. */
export async function deleteTrashItemForever(
  admin: Client,
  itemId: string,
): Promise<void> {
  const { data: row } = await admin
    .from("trash_items")
    .select(ITEM_COLUMNS)
    .eq("id", itemId)
    .maybeSingle();
  if (!row) return;
  const item = row as ItemRow;
  if (item.kind === "form") {
    await deleteFormsForGood(admin, [item.form_id!]);
    await dropFromFolderItems(admin, [item.form_id!]);
  } else if (item.kind === "folder") {
    await deleteFormsForGood(admin, await stillTrashed(admin, item.form_ids));
    const { error } = await admin.from("folders").delete().eq("id", item.folder_id!);
    if (error) throw error;
  } else {
    await removeTrashedResponseFiles(admin, { itemIds: [item.id] });
  }
  await admin.from("trash_items").delete().eq("id", item.id);
}

/** Deletes a form for good, whether or not it's in Trash (the API's
 * `?permanent=true`). The caller checks it's the workspace's. */
export async function deleteFormForever(admin: Client, formId: string): Promise<void> {
  await deleteFormsForGood(admin, [formId]);
  await dropFromFolderItems(admin, [formId]);
}

/** Deletes one response for good, live or in Trash (the API's
 * `?permanent=true`). False when the workspace has no such response. */
export async function deleteResponseForever(
  admin: Client,
  workspaceId: string,
  responseId: string,
): Promise<boolean> {
  const { data: live } = await admin
    .from("responses")
    .select("id, forms!inner(workspace_id)")
    .eq("id", responseId)
    .eq("forms.workspace_id", workspaceId)
    .maybeSingle();
  if (live) {
    await removeUploadFiles(admin, { responseIds: [responseId] });
    const { error } = await admin.from("responses").delete().eq("id", responseId);
    if (error) throw error;
    return true;
  }
  const { data: trashed } = await admin
    .from("trashed_responses")
    .select("response_id, trash_item_id, upload_paths, trash_items!inner(workspace_id)")
    .eq("response_id", responseId)
    .eq("trash_items.workspace_id", workspaceId)
    .maybeSingle();
  if (!trashed) return false;
  if (trashed.upload_paths.length) {
    const { error } = await admin.storage
      .from("response-uploads")
      .remove(trashed.upload_paths);
    if (error) throw error;
  }
  await admin.from("trashed_responses").delete().eq("response_id", responseId);
  const { count } = await admin
    .from("trashed_responses")
    .select("response_id", { count: "exact", head: true })
    .eq("trash_item_id", trashed.trash_item_id);
  if (!count) {
    await admin.from("trash_items").delete().eq("id", trashed.trash_item_id);
  } else {
    await admin
      .from("trash_items")
      .update({ item_count: count })
      .eq("id", trashed.trash_item_id);
  }
  return true;
}

/**
 * The daily job: deletes for good what has been in Trash for 30 days,
 * a batch of 1,000 at a time, with its files.
 */
export async function purgeExpiredTrash(
  admin: Client,
  now: Date = new Date(),
): Promise<{ purged: number }> {
  const cutoff = new Date(now.getTime() - TRASH_DAYS * DAY_MS).toISOString();
  let purged = 0;
  for (;;) {
    const { data, error } = await admin
      .from("trash_items")
      .select("id")
      .lt("deleted_at", cutoff)
      .order("deleted_at")
      .limit(PURGE_BATCH);
    if (error) throw error;
    if (!data?.length) break;
    for (const row of data) {
      await deleteTrashItemForever(admin, row.id);
      purged += 1;
    }
    if (data.length < PURGE_BATCH) break;
  }
  return { purged };
}

export type { TrashEvent };
