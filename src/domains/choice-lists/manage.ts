import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { hitRateLimit } from "@/domains/abuse";
import { LIST_SAVES_PER_HOUR, MAX_LEVELS, MIN_LEVELS, type ListItem } from "./model";
import { listUsage, saveItems } from "./queries";

type Client = SupabaseClient<Database>;

/**
 * The workspace's lists (P3 spec 57): saving, deleting and the summary
 * the Lists page and the builder show. Callers have checked who's asking
 * (an editor of the workspace) and, for sheet lists, the plan.
 */

export type ListSummary = {
  id: string;
  name: string;
  levels: string[];
  source: "own" | "sheet";
  itemCount: number;
  usedBy: number;
  updatedAt: string;
  refreshedAt: string | null;
  lastError: string | null;
  paused: boolean;
  copiedFrom: string | null;
};

export async function listSummaries(
  supabase: Client,
  workspaceId: string,
): Promise<ListSummary[]> {
  const [{ data }, usage] = await Promise.all([
    supabase
      .from("choice_lists")
      .select(
        "id, name, levels, source, item_count, updated_at, refreshed_at, last_error, paused, copied_from",
      )
      .eq("workspace_id", workspaceId)
      .order("name"),
    listUsage(supabase, workspaceId).catch(() => new Map<string, number>()),
  ]);
  return (data ?? []).map((l) => ({
    id: l.id,
    name: l.name,
    levels: l.levels,
    source: l.source as "own" | "sheet",
    itemCount: l.item_count,
    usedBy: usage.get(l.id) ?? 0,
    updatedAt: l.updated_at,
    refreshedAt: l.refreshed_at,
    lastError: l.last_error,
    paused: l.paused,
    copiedFrom: l.copied_from,
  }));
}

export function cleanLevels(levels: unknown): string[] | null {
  if (!Array.isArray(levels)) return null;
  const names = levels.map((l) => (typeof l === "string" ? l.trim().slice(0, 40) : ""));
  if (names.length < MIN_LEVELS || names.length > MAX_LEVELS || names.some((n) => !n))
    return null;
  if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) return null;
  return names;
}

export type SaveResult =
  { ok: true; id: string; items: number } | { ok: false; message: string };

/** 30 saves an hour per workspace (server rule 4). */
export async function saveAllowed(admin: Client, workspaceId: string): Promise<boolean> {
  const { allowed } = await hitRateLimit(
    admin,
    `list-saves:${workspaceId}`,
    LIST_SAVES_PER_HOUR,
    60 * 60_000,
  );
  return allowed;
}

/** Creates or replaces an own list (name, levels and every item). */
export async function saveOwnList(
  admin: Client,
  input: {
    workspaceId: string;
    userId: string;
    id?: string | null;
    name: string;
    levels: string[];
    items: ListItem[];
  },
): Promise<SaveResult> {
  const name = input.name.trim().slice(0, 80);
  if (!name) return { ok: false, message: "Give the list a name." };
  let id = input.id ?? null;
  if (id) {
    const { data: existing } = await admin
      .from("choice_lists")
      .select("id, source, levels")
      .eq("id", id)
      .eq("workspace_id", input.workspaceId)
      .maybeSingle();
    if (!existing) return { ok: false, message: "List not found." };
    if (existing.source !== "own")
      return {
        ok: false,
        message: "This list comes from a Google Sheet. Edit the sheet.",
      };
    const { error } = await admin
      .from("choice_lists")
      .update({ name, levels: input.levels, updated_at: new Date().toISOString() })
      .eq("id", id);
    if (error) return { ok: false, message: "Couldn't save the list. Try again." };
  } else {
    const { data, error } = await admin
      .from("choice_lists")
      .insert({
        workspace_id: input.workspaceId,
        name,
        levels: input.levels,
        source: "own",
        created_by: input.userId,
      })
      .select("id")
      .single();
    if (error?.message?.includes("list_limit"))
      return {
        ok: false,
        message: "A workspace can have up to 200 lists. Delete one first.",
      };
    if (error || !data)
      return { ok: false, message: "Couldn't save the list. Try again." };
    id = data.id;
  }
  const count = await saveItems(admin, id, input.items).catch(() => null);
  if (count === null)
    return { ok: false, message: "Couldn't save the list's choices. Try again." };
  return { ok: true, id, items: count };
}

/** A list no form uses can be deleted. */
export async function deleteList(
  admin: Client,
  supabase: Client,
  workspaceId: string,
  id: string,
): Promise<{ ok: true; name: string } | { ok: false; message: string }> {
  const { data: list } = await admin
    .from("choice_lists")
    .select("id, name")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!list) return { ok: false, message: "List not found." };
  const used = (await listUsage(supabase, workspaceId)).get(id) ?? 0;
  if (used > 0) {
    return {
      ok: false,
      message: `${used === 1 ? "A form uses" : `${used} forms use`} this list. Change ${used === 1 ? "its questions" : "their questions"} first.`,
    };
  }
  const { error } = await admin.from("choice_lists").delete().eq("id", id);
  if (error) return { ok: false, message: "Couldn't delete the list. Try again." };
  return { ok: true, name: list.name };
}
