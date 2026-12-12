import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { ThemeV1 } from "@/domains/forms/schema/v1";
import {
  MEDIA_KINDS,
  type BrandFile,
  type KitItem,
  type MediaKind,
  type ShareScope,
  type SharedFile,
  type SharedTheme,
} from "./shared";

export * from "./shared";

type Client = SupabaseClient<Database>;

type FileRow = {
  id: string;
  name: string;
  kind: string;
  url: string;
  mime_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
};

const FILE_COLUMNS = "id, name, kind, url, mime_type, size_bytes, width, height";

export function toBrandFile(row: FileRow): BrandFile {
  return {
    id: row.id,
    name: row.name,
    kind: (MEDIA_KINDS as readonly string[]).includes(row.kind)
      ? (row.kind as MediaKind)
      : "picture",
    url: row.url,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    width: row.width,
    height: row.height,
  };
}

/**
 * The agency's brand kit (P1 spec 12, kit-01): every item with what it
 * is, who it's shared with and where it's used. Read as the signed-in
 * member: row-level security shows the agency's team its own kit.
 */
export async function listBrandKit(admin: Client, homeId: string): Promise<KitItem[]> {
  const [{ data: items, error }, usage] = await Promise.all([
    admin
      .from("brand_items")
      .select(
        "id, kind, ref_id, share_scope, created_at, brand_item_shares(workspace_id)",
      )
      .eq("agency_id", homeId)
      .order("created_at", { ascending: false }),
    admin.rpc("brand_kit_usage", { p_home: homeId }),
  ]);
  if (error) throw error;
  if (usage.error) throw usage.error;
  const ids = (kind: string) =>
    (items ?? []).filter((i) => i.kind === kind).map((i) => i.ref_id);
  const [files, themes, templates] = await Promise.all([
    ids("file").length
      ? admin.from("media_files").select(FILE_COLUMNS).in("id", ids("file"))
      : { data: [], error: null },
    ids("theme").length
      ? admin.from("brand_themes").select("id, name, theme").in("id", ids("theme"))
      : { data: [], error: null },
    ids("template").length
      ? admin
          .from("workspace_templates")
          .select("id, title, schema")
          .in("id", ids("template"))
      : { data: [], error: null },
  ]);
  for (const r of [files, themes, templates]) if (r.error) throw r.error;
  const used = new Map(
    (usage.data ?? []).map((u) => [
      u.item_id,
      { forms: u.form_count, workspaces: u.workspace_names ?? [] },
    ]),
  );
  return (items ?? []).flatMap((item): KitItem[] => {
    const base = {
      id: item.id,
      refId: item.ref_id,
      scope: item.share_scope as ShareScope,
      sharedWith: (item.brand_item_shares ?? []).map((s) => s.workspace_id),
      usage: used.get(item.id) ?? { forms: 0, workspaces: [] },
    };
    if (item.kind === "file") {
      const row = (files.data as FileRow[]).find((f) => f.id === item.ref_id);
      return row
        ? [{ ...base, kind: "file", name: row.name, file: toBrandFile(row) }]
        : [];
    }
    if (item.kind === "theme") {
      const row = (themes.data as { id: string; name: string; theme: unknown }[]).find(
        (t) => t.id === item.ref_id,
      );
      const theme = row ? ThemeV1.safeParse(row.theme) : null;
      return row && theme?.success
        ? [{ ...base, kind: "theme", name: row.name, theme: theme.data }]
        : [];
    }
    const row = (templates.data as { id: string; title: string; schema: unknown }[]).find(
      (t) => t.id === item.ref_id,
    );
    const questions =
      (row?.schema as { questions?: { type?: string }[] } | null)?.questions ?? [];
    return row
      ? [
          {
            ...base,
            kind: "template",
            name: row.title,
            questionCount: questions.filter(
              (q) => q.type !== "welcome_screen" && q.type !== "page_break",
            ).length,
          },
        ]
      : [];
  });
}

/** The brand items showing in a workspace that another workspace (its
 * agency) owns, for the pickers' Shared tab. */
async function sharedIn(admin: Client, workspaceId: string, kind: "file" | "theme") {
  const { data, error } = await admin.rpc("brand_items_in", { p_workspace: workspaceId });
  if (error) throw error;
  return (data ?? []).filter((i) => i.kind === kind && !i.own);
}

/** Pictures an agency shares with this workspace (kit-m1). */
export async function sharedFilesIn(
  admin: Client,
  workspaceId: string,
): Promise<SharedFile[]> {
  const items = await sharedIn(admin, workspaceId, "file");
  if (!items.length) return [];
  const { data, error } = await admin
    .from("media_files")
    .select(FILE_COLUMNS)
    .in(
      "id",
      items.map((i) => i.ref_id),
    );
  if (error) throw error;
  return items.flatMap((i) => {
    const row = (data as FileRow[]).find((f) => f.id === i.ref_id);
    return row ? [{ ...toBrandFile(row), agencyName: i.agency_name }] : [];
  });
}

/** Themes an agency shares with this workspace, for the theme list. */
export async function sharedThemesIn(
  admin: Client,
  workspaceId: string,
): Promise<SharedTheme[]> {
  const items = await sharedIn(admin, workspaceId, "theme");
  if (!items.length) return [];
  const { data, error } = await admin
    .from("brand_themes")
    .select("id, name, theme")
    .in(
      "id",
      items.map((i) => i.ref_id),
    );
  if (error) throw error;
  return items.flatMap((i) => {
    const row = data?.find((t) => t.id === i.ref_id);
    const theme = row ? ThemeV1.safeParse(row.theme) : null;
    return row && theme?.success
      ? [{ id: row.id, name: row.name, theme: theme.data, agencyName: i.agency_name }]
      : [];
  });
}

/** Template ids an agency shares with this workspace, with its name. */
export async function sharedTemplateIdsIn(
  admin: Client,
  workspaceId: string,
): Promise<{ ids: string[]; agencyName: string | null }> {
  const { data, error } = await admin.rpc("brand_items_in", { p_workspace: workspaceId });
  if (error) throw error;
  const items = (data ?? []).filter((i) => i.kind === "template" && !i.own);
  return { ids: items.map((i) => i.ref_id), agencyName: items[0]?.agency_name ?? null };
}

/** The workspace's own pictures (the picker's "This workspace" tab). */
export async function ownFiles(
  supabase: Client,
  workspaceId: string,
): Promise<BrandFile[]> {
  const { data, error } = await supabase
    .from("media_files")
    .select(FILE_COLUMNS)
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data as FileRow[]).map(toBrandFile);
}

/** Whether a workspace has a picture library: an agency's own workspace
 * or one of its clients (other plans keep per-form files, spec 12). */
export async function hasLibrary(admin: Client, workspaceId: string): Promise<boolean> {
  const { data } = await admin
    .from("workspaces")
    .select("kind, agency_id, agencies!workspaces_agency_id_fkey(status)")
    .eq("id", workspaceId)
    .maybeSingle();
  if (!data || data.kind === "standard" || !data.agency_id) return false;
  const agency = data.agencies as { status: string } | null;
  return agency?.status === "active";
}
