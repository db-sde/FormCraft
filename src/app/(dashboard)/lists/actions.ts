"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { canEdit } from "@/domains/workspaces";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { recordAudit } from "@/domains/audit/record";
import { getConnection } from "@/domains/connectors/framework";
import "@/domains/connectors/registry";
import {
  readHeaders,
  sheetTabs,
  SourceError,
  spreadsheetIdFrom,
} from "@/domains/sources/read";
import { listToCsv, type ListItem } from "@/domains/choice-lists/model";
import { listItems, resolveList } from "@/domains/choice-lists/queries";
import {
  cleanLevels,
  deleteList,
  listSummaries,
  saveAllowed,
  type ListSummary,
} from "@/domains/choice-lists/manage";
import {
  refreshSheetList,
  SHEET_LISTS_PLAN,
  SheetColumns,
} from "@/domains/choice-lists/sheet";

/**
 * The workspace's lists for dependent dropdowns (P3 spec 57): what the
 * Lists page and the builder call besides /api/lists/save. Members read;
 * editors change; Google Sheet lists need Pro (data lookups).
 */

type Fail = { ok: false; message: string };
const fail = (message: string): Fail => ({ ok: false, message });
const uuid = z.string().uuid();

async function editor() {
  const ctx = await getCurrentWorkspace();
  if (!canEdit(ctx.workspace.role)) return null;
  return ctx;
}

async function ownList(workspaceId: string, id: string) {
  if (!uuid.safeParse(id).success) return null;
  const { data } = await createAdminClient()
    .from("choice_lists")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  return data;
}

export async function deleteListAction(id: string): Promise<{ ok: true } | Fail> {
  const ctx = await editor();
  if (!ctx) return fail("Only editors can change lists.");
  const result = await deleteList(
    createAdminClient(),
    ctx.supabase,
    ctx.workspace.id,
    id,
  );
  if (!result.ok) return result;
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "choice_list.deleted",
    target: { type: "choice_list", id },
    metadata: { name: result.name },
  });
  revalidatePath("/lists");
  return { ok: true };
}

/** "Download as CSV". */
export async function listCsvAction(
  id: string,
): Promise<{ ok: true; filename: string; csv: string } | Fail> {
  const { workspace } = await getCurrentWorkspace();
  const list = await ownList(workspace.id, id);
  if (!list) return fail("List not found.");
  const items = await listItems(createAdminClient(), list.id);
  const safe = list.name.replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "list";
  return { ok: true, filename: `${safe}.csv`, csv: listToCsv(list.levels, items) };
}

/** A list's rows as text to edit (one row per path, tabs between levels
 * when a value has a comma). Long lists are edited by uploading a CSV. */
export async function listTextAction(
  id: string,
): Promise<{ ok: true; text: string; items: ListItem[] } | Fail> {
  const { workspace } = await getCurrentWorkspace();
  const list = await ownList(workspace.id, id);
  if (!list) return fail("List not found.");
  if (list.item_count > 5000)
    return fail(
      "This list is long: download it as a CSV, change it, and upload it again.",
    );
  const items = await listItems(createAdminClient(), list.id);
  const csv = listToCsv(list.levels, items).trim().split("\r\n").slice(1);
  const rows = csv.map((line) =>
    [...line.matchAll(/"((?:[^"]|"")*)"/g)]
      .map((m) => m[1].replace(/""/g, '"').replace(/^'(?=[=+\-@])/, ""))
      .slice(0, list.levels.length),
  );
  const tab = rows.some((r) => r.some((c) => c.includes(",")));
  const text = rows
    .map((r) => {
      let end = r.length;
      while (end > 0 && !r[end - 1]) end -= 1;
      return r.slice(0, end).join(tab ? "\t" : ", ");
    })
    .join("\n");
  return { ok: true, text, items };
}

// ---- Google Sheet lists -------------------------------------------------------

export type SheetSetup = {
  allowed: boolean;
  connections: { id: string; label: string; ok: boolean }[];
};

export async function sheetSetupAction(): Promise<SheetSetup> {
  const { workspace } = await getCurrentWorkspace();
  const admin = createAdminClient();
  const plan = await getWorkspacePlan(admin, workspace.id);
  const { data } = await admin
    .from("connector_connections")
    .select("id, label, status")
    .eq("workspace_id", workspace.id)
    .is("user_id", null)
    .eq("provider", "google_sheets");
  return {
    allowed: Boolean(plan.entitlements.data_lookups),
    connections: (data ?? []).map((c) => ({
      id: c.id,
      label: c.label ?? "Google account",
      ok: c.status === "ok",
    })),
  };
}

async function sheetAccess(connectionId: string) {
  const ctx = await editor();
  if (!ctx) return { error: "Only editors can change lists." } as const;
  const admin = createAdminClient();
  const plan = await getWorkspacePlan(admin, ctx.workspace.id);
  if (!plan.entitlements.data_lookups) return { error: SHEET_LISTS_PLAN } as const;
  if (!uuid.safeParse(connectionId).success)
    return { error: "Connect Google Sheets first." } as const;
  const c = await getConnection(admin, connectionId);
  if (
    !c ||
    c.workspaceId !== ctx.workspace.id ||
    c.userId ||
    c.provider !== "google_sheets"
  )
    return { error: "Connect Google Sheets first." } as const;
  return { ...ctx, admin } as const;
}

const readFailed = (error: unknown) =>
  error instanceof SourceError ? error.message : "Couldn't read the sheet. Try again.";

/** A pasted link: the spreadsheet's tabs. */
export async function sheetListTabsAction(
  connectionId: string,
  link: string,
): Promise<{ ok: true; spreadsheetId: string; tabs: string[] } | Fail> {
  const ctx = await sheetAccess(connectionId);
  if ("error" in ctx) return fail(ctx.error ?? "Not allowed.");
  const spreadsheetId = spreadsheetIdFrom(link);
  if (!spreadsheetId) return fail("Paste a Google Sheets link.");
  try {
    const tabs = await sheetTabs(ctx.admin, connectionId, spreadsheetId);
    return { ok: true, spreadsheetId, tabs: tabs.map((t) => t.title) };
  } catch (error) {
    return fail(readFailed(error));
  }
}

export async function sheetListHeadersAction(
  connectionId: string,
  spreadsheetId: string,
  tab: string,
): Promise<{ ok: true; headers: string[] } | Fail> {
  const ctx = await sheetAccess(connectionId);
  if ("error" in ctx) return fail(ctx.error ?? "Not allowed.");
  try {
    const headers = await readHeaders(ctx.admin, {
      provider: "google_sheets",
      connection_id: connectionId,
      locator: { spreadsheetId, sheetTitle: tab },
    });
    return { ok: true, headers };
  } catch (error) {
    return fail(readFailed(error));
  }
}

const SheetListInput = z.object({
  id: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(1).max(80),
  levels: z.array(z.string()).min(2).max(4),
  connectionId: z.string().uuid(),
  spreadsheetId: z.string().regex(/^[A-Za-z0-9_-]{20,100}$/),
  tab: z.string().min(1).max(100),
  columns: SheetColumns,
});

/** Creates (or changes) a sheet list and reads the sheet now. */
export async function saveSheetListAction(
  input: z.input<typeof SheetListInput>,
): Promise<{ ok: true; id: string; items: number } | Fail> {
  const parsed = SheetListInput.safeParse(input);
  if (!parsed.success) return fail("Pick a column for each level.");
  const v = parsed.data;
  const levels = cleanLevels(v.levels);
  if (!levels || levels.length !== v.columns.levels.length)
    return fail("Pick a column for each level.");
  const ctx = await sheetAccess(v.connectionId);
  if ("error" in ctx) return fail(ctx.error ?? "Not allowed.");
  if (!(await saveAllowed(ctx.admin, ctx.workspace.id)))
    return fail("You've saved lists 30 times in the last hour. Try again later.");
  const fields = {
    name: v.name,
    levels,
    connection_id: v.connectionId,
    locator: { spreadsheetId: v.spreadsheetId, sheetTitle: v.tab },
    columns: v.columns,
    paused: false,
    updated_at: new Date().toISOString(),
  };
  let id = v.id ?? null;
  if (id) {
    const list = await ownList(ctx.workspace.id, id);
    if (!list || list.source !== "sheet") return fail("List not found.");
    await ctx.admin.from("choice_lists").update(fields).eq("id", id);
  } else {
    const { data, error } = await ctx.admin
      .from("choice_lists")
      .insert({
        ...fields,
        workspace_id: ctx.workspace.id,
        source: "sheet",
        created_by: ctx.user.id,
      })
      .select("id")
      .single();
    if (error?.message?.includes("list_limit"))
      return fail("A workspace can have up to 200 lists. Delete one first.");
    if (error || !data) return fail("Couldn't save the list. Try again.");
    id = data.id;
  }
  const list = await ownList(ctx.workspace.id, id);
  const refreshed = list ? await refreshSheetList(ctx.admin, list) : null;
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "choice_list.saved",
    target: { type: "choice_list", id },
    metadata: { source: "sheet", items: refreshed?.ok ? refreshed.items : 0 },
  });
  revalidatePath("/lists");
  if (refreshed && !refreshed.ok) return fail(refreshed.message);
  return { ok: true, id, items: refreshed?.ok ? refreshed.items : 0 };
}

/** "Refresh now" (and confirming a copied sheet list). */
export async function refreshSheetListAction(
  id: string,
): Promise<{ ok: true; items: number } | Fail> {
  const { workspace } = await getCurrentWorkspace();
  const list = await ownList(workspace.id, id);
  if (!list || list.source !== "sheet") return fail("List not found.");
  const ctx = await sheetAccess(list.connection_id ?? "");
  if ("error" in ctx) return fail(ctx.error ?? "Not allowed.");
  if (list.paused)
    await ctx.admin.from("choice_lists").update({ paused: false }).eq("id", id);
  const result = await refreshSheetList(ctx.admin, { ...list, paused: false });
  revalidatePath("/lists");
  return result.ok ? result : fail(result.message);
}

/** The builder's view of the workspace's lists (members). */
export async function builderListsAction(): Promise<ListSummary[]> {
  const { supabase, workspace } = await getCurrentWorkspace();
  return listSummaries(supabase, workspace.id);
}

const LabelQuery = z.object({
  source: z.enum(["list", "places"]),
  listId: z.string().uuid().optional(),
  level: z.number().int().min(1).max(4),
  query: z.string().max(200),
});

/** Logic on a dependent level (P3 spec 57): labels starting with what's
 * typed, and whether the value typed is still in the list (a rule on a
 * removed choice gets a warning). */
export async function levelLabelsAction(
  input: z.input<typeof LabelQuery>,
): Promise<{ labels: string[]; exists: boolean }> {
  const parsed = LabelQuery.safeParse(input);
  if (!parsed.success) return { labels: [], exists: false };
  const { source, listId, level, query } = parsed.data;
  const { workspace } = await getCurrentWorkspace();
  const admin = createAdminClient();
  const text = query.trim();
  const like = `${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  if (source === "list") {
    const list = listId ? await resolveList(admin, workspace.id, listId) : null;
    if (!list) return { labels: [], exists: false };
    const [{ data: some }, { count }] = await Promise.all([
      admin
        .from("choice_list_items")
        .select("label")
        .eq("list_id", list.id)
        .eq("level", level)
        .ilike("label", like)
        .order("label")
        .limit(40),
      text
        ? admin
            .from("choice_list_items")
            .select("id", { count: "exact", head: true })
            .eq("list_id", list.id)
            .eq("level", level)
            .eq("label", text)
        : Promise.resolve({ count: 0 }),
    ]);
    return {
      labels: [...new Set((some ?? []).map((r) => r.label))].slice(0, 20),
      exists: (count ?? 0) > 0,
    };
  }
  if (level > 3) return { labels: [], exists: false };
  const table = level === 1 ? "geo_countries" : level === 2 ? "geo_admin1" : "geo_cities";
  const [{ data: some }, { count }] = await Promise.all([
    admin.from(table).select("name").ilike("name", like).order("name").limit(40),
    text
      ? admin.from(table).select("name", { count: "exact", head: true }).eq("name", text)
      : Promise.resolve({ count: 0 }),
  ]);
  return {
    labels: [...new Set((some ?? []).map((r) => r.name))].slice(0, 20),
    exists: (count ?? 0) > 0,
  };
}
