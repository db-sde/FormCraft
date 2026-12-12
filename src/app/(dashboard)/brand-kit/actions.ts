"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { canAdmin, canEdit } from "@/domains/workspaces";
import { hasPermission } from "@/domains/workspaces/permissions";
import { cannotCreate } from "@/domains/workspaces/status";
import { agencyOf } from "@/domains/agencies";
import { recordAudit } from "@/domains/audit/record";
import { publishForm } from "@/domains/forms/queries";
import { sameFormSchema } from "@/domains/forms/schema/validate";
import {
  fileTitle,
  guessMediaKind,
  hasLibrary,
  MEDIA_KINDS,
  ownFiles,
  SHARE_SCOPES,
  sharedFilesIn,
  toBrandFile,
  type BrandFile,
  type SharedFile,
} from "@/domains/brand-kit";

/**
 * The shared brand kit (P1 spec 12). Every write here goes through the
 * service role after the person is checked: the agency's team admins
 * (an owner or admin of the agency's own workspace) manage the kit;
 * client users only read what's shared with them, through row-level
 * security and the checks below.
 */

const BUCKET = "theme-assets";
const EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};
const SHARP_FORMAT: Record<string, string> = {
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};
const uuid = z.string().uuid();

type Fail = { ok: false; message: string };

/** The agency's own workspace, opened by one of its team's admins. */
async function kitAdmin() {
  const ctx = await getCurrentWorkspace();
  const { workspace } = ctx;
  if (
    workspace.kind !== "agency_home" ||
    workspace.viaAgency ||
    !canAdmin(workspace.role)
  ) {
    return null;
  }
  const admin = createAdminClient();
  const found = await agencyOf(admin, workspace.id);
  if (!found || found.agency.status !== "active") return null;
  return { ...ctx, admin, agency: found.agency };
}

const NOT_ALLOWED: Fail = {
  ok: false,
  message: "Only the agency's admins can change the brand kit.",
};

/** A picture just uploaded to storage, checked by reading it: its real
 * type, size and dimensions, never the browser's word for them. */
async function inspectUpload(
  admin: ReturnType<typeof createAdminClient>,
  path: string,
): Promise<{ mime: string; size: number; width: number; height: number } | null> {
  const { data, error } = await admin.storage.from(BUCKET).download(path);
  if (error || !data) return null;
  const bytes = Buffer.from(await data.arrayBuffer());
  if (bytes.length > 5 * 1024 * 1024) return null;
  try {
    const sharp = (await import("sharp")).default;
    const meta = await sharp(bytes, { pages: 1 }).metadata();
    const mime = meta.format ? SHARP_FORMAT[meta.format] : undefined;
    if (!mime || !meta.width || !meta.height) return null;
    const ext = path.split(".").pop();
    if (EXTENSIONS[mime] !== ext) return null;
    return { mime, size: bytes.length, width: meta.width, height: meta.height };
  } catch {
    return null;
  }
}

/** A one-time upload address in the agency's library folder. The
 * signed-in user's own client makes it, so storage's row-level security
 * decides too. */
export async function kitUploadUrlAction(
  contentType: string,
): Promise<{ ok: true; path: string; token: string } | Fail> {
  const ctx = await kitAdmin();
  if (!ctx) return NOT_ALLOWED;
  const ext = EXTENSIONS[contentType];
  if (!ext) return { ok: false, message: "Use a PNG, JPEG, WebP or GIF image." };
  const path = `${ctx.workspace.id}/library/${crypto.randomUUID()}.${ext}`;
  const { data, error } = await ctx.supabase.storage
    .from(BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data) return { ok: false, message: "The upload failed. Try again." };
  return { ok: true, path, token: data.token };
}

/** Adds an uploaded picture to the agency's brand kit, shared with every
 * client workspace (the spec's default). */
export async function addKitFileAction(
  path: string,
  filename: string,
): Promise<{ ok: true; file: BrandFile } | Fail> {
  const ctx = await kitAdmin();
  if (!ctx) return NOT_ALLOWED;
  if (
    typeof path !== "string" ||
    !new RegExp(`^${ctx.workspace.id}/library/[0-9a-f-]{36}\\.(png|jpg|webp|gif)$`).test(
      path,
    )
  ) {
    return { ok: false, message: "That upload wasn't found." };
  }
  const meta = await inspectUpload(ctx.admin, path);
  if (!meta) {
    await ctx.admin.storage.from(BUCKET).remove([path]);
    return { ok: false, message: "That file isn't a picture we can use. Try another." };
  }
  const url = ctx.admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  const { data, error } = await ctx.admin
    .from("media_files")
    .insert({
      workspace_id: ctx.workspace.id,
      name: fileTitle(String(filename ?? "")),
      kind: guessMediaKind(meta.mime, meta.width, meta.height),
      storage_path: path,
      url,
      mime_type: meta.mime,
      size_bytes: meta.size,
      width: meta.width,
      height: meta.height,
      created_by: ctx.user.id,
    })
    .select("id, name, kind, url, mime_type, size_bytes, width, height")
    .single();
  if (error || !data) return { ok: false, message: "Couldn't add it. Try again." };
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "brand_kit.file_added",
    target: { type: "media_file", id: data.id },
    metadata: { name: data.name },
  });
  revalidatePath("/brand-kit");
  return { ok: true, file: toBrandFile(data) };
}

/** Who sees an item: every client workspace, the ones ticked, or only
 * the agency's own workspace. */
export async function setShareAction(
  itemId: string,
  scope: string,
  workspaceIds: string[] = [],
): Promise<{ ok: true } | Fail> {
  const ctx = await kitAdmin();
  if (!ctx) return NOT_ALLOWED;
  const parsed = z
    .object({
      itemId: uuid,
      scope: z.enum(SHARE_SCOPES),
      workspaceIds: z.array(uuid).max(1000),
    })
    .safeParse({ itemId, scope, workspaceIds });
  if (!parsed.success) return { ok: false, message: "Choose who sees it." };
  const { data: item } = await ctx.admin
    .from("brand_items")
    .select("id, kind")
    .eq("id", parsed.data.itemId)
    .eq("agency_id", ctx.workspace.id)
    .maybeSingle();
  if (!item) return { ok: false, message: "That item isn't in your brand kit." };
  let chosen: string[] = [];
  if (parsed.data.scope === "chosen") {
    const { data: clients } = await ctx.admin
      .from("workspaces")
      .select("id")
      .eq("agency_id", ctx.agency.id)
      .eq("kind", "client")
      .in(
        "id",
        parsed.data.workspaceIds.length ? parsed.data.workspaceIds : [ctx.workspace.id],
      );
    chosen = (clients ?? []).map((c) => c.id);
    if (!chosen.length) return { ok: false, message: "Tick at least one client." };
  }
  const { error } = await ctx.admin
    .from("brand_items")
    .update({ share_scope: parsed.data.scope })
    .eq("id", item.id);
  if (error) return { ok: false, message: "Couldn't change it. Try again." };
  await ctx.admin.from("brand_item_shares").delete().eq("brand_item_id", item.id);
  if (chosen.length) {
    const { error: shareError } = await ctx.admin
      .from("brand_item_shares")
      .insert(chosen.map((w) => ({ brand_item_id: item.id, workspace_id: w })));
    if (shareError) return { ok: false, message: "Couldn't change it. Try again." };
  }
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "brand_kit.shared",
    target: { type: "brand_item", id: item.id },
    metadata: { scope: parsed.data.scope, clients: chosen.length },
  });
  revalidatePath("/brand-kit");
  return { ok: true };
}

/** Renames a picture, or says what it is (logo, favicon, background). */
export async function updateKitFileAction(
  fileId: string,
  patch: { name?: string; kind?: string },
): Promise<{ ok: true } | Fail> {
  const ctx = await kitAdmin();
  if (!ctx) return NOT_ALLOWED;
  const parsed = z
    .object({
      fileId: uuid,
      name: z.string().trim().min(1).max(80).optional(),
      kind: z.enum(MEDIA_KINDS).optional(),
    })
    .safeParse({ fileId, ...patch });
  if (!parsed.success) return { ok: false, message: "Name it (up to 80 characters)." };
  const { error, data } = await ctx.admin
    .from("media_files")
    .update({
      ...(parsed.data.name ? { name: parsed.data.name } : {}),
      ...(parsed.data.kind ? { kind: parsed.data.kind } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", parsed.data.fileId)
    .eq("workspace_id", ctx.workspace.id)
    .select("id");
  if (error || !data?.length) return { ok: false, message: "Couldn't save it." };
  revalidatePath("/brand-kit");
  return { ok: true };
}

/** Takes a picture out of the brand kit. The file stays at its address,
 * so forms that show it (and their live versions) keep working. */
export async function removeKitFileAction(itemId: string): Promise<{ ok: true } | Fail> {
  const ctx = await kitAdmin();
  if (!ctx) return NOT_ALLOWED;
  if (!uuid.safeParse(itemId).success) return { ok: false, message: "Not found." };
  const { data: item } = await ctx.admin
    .from("brand_items")
    .select("ref_id")
    .eq("id", itemId)
    .eq("agency_id", ctx.workspace.id)
    .eq("kind", "file")
    .maybeSingle();
  if (!item) return { ok: false, message: "Not found." };
  const { error } = await ctx.admin
    .from("media_files")
    .delete()
    .eq("id", item.ref_id)
    .eq("workspace_id", ctx.workspace.id);
  if (error) return { ok: false, message: "Couldn't remove it." };
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "brand_kit.file_removed",
    target: { type: "media_file", id: item.ref_id },
  });
  revalidatePath("/brand-kit");
  return { ok: true };
}

/** Before "Replace file everywhere": how many forms use the file, and
 * how many of them have no other unpublished changes. */
export async function replacePreviewAction(
  itemId: string,
): Promise<{ ok: true; forms: number; clean: number; workspaces: string[] } | Fail> {
  const ctx = await kitAdmin();
  if (!ctx) return NOT_ALLOWED;
  const file = await kitFile(ctx, itemId);
  if (!file) return { ok: false, message: "Not found." };
  const using = await formsUsing(ctx, file.url);
  return {
    ok: true,
    forms: using.length,
    clean: using.filter((f) => f.clean).length,
    workspaces: [...new Set(using.map((f) => f.workspaceName))].sort(),
  };
}

async function kitFile(
  ctx: NonNullable<Awaited<ReturnType<typeof kitAdmin>>>,
  itemId: string,
) {
  if (!uuid.safeParse(itemId).success) return null;
  const { data: item } = await ctx.admin
    .from("brand_items")
    .select("ref_id")
    .eq("id", itemId)
    .eq("agency_id", ctx.workspace.id)
    .eq("kind", "file")
    .maybeSingle();
  if (!item) return null;
  const { data } = await ctx.admin
    .from("media_files")
    .select("id, url, storage_path")
    .eq("id", item.ref_id)
    .maybeSingle();
  return data;
}

async function formsUsing(
  ctx: NonNullable<Awaited<ReturnType<typeof kitAdmin>>>,
  url: string,
) {
  const { data, error } = await ctx.admin.rpc("brand_forms_using", {
    p_home: ctx.workspace.id,
    p_url: url,
  });
  if (error) throw error;
  return (data ?? []).map((f) => ({
    formId: f.form_id,
    workspaceId: f.workspace_id,
    workspaceName: f.workspace_name,
    title: f.title,
    // Live, and the draft is the live version but for this file.
    clean: f.published !== null && sameFormSchema(f.published, f.draft),
  }));
}

/**
 * Replace file everywhere (kit-01): the new picture takes the item's
 * place in every form's draft, brand theme and template across the
 * agency; each form shows it from its next publish. With `publishAll`,
 * forms with no other unpublished changes are published now, each only
 * where the person may publish.
 */
export async function replaceKitFileAction(
  itemId: string,
  path: string,
  publishAll: boolean,
): Promise<
  { ok: true; changed: number; published: number; notPublished: number } | Fail
> {
  const ctx = await kitAdmin();
  if (!ctx) return NOT_ALLOWED;
  const file = await kitFile(ctx, itemId);
  if (!file) return { ok: false, message: "Not found." };
  if (
    typeof path !== "string" ||
    !new RegExp(`^${ctx.workspace.id}/library/[0-9a-f-]{36}\\.(png|jpg|webp|gif)$`).test(
      path,
    )
  ) {
    return { ok: false, message: "That upload wasn't found." };
  }
  const meta = await inspectUpload(ctx.admin, path);
  if (!meta) {
    await ctx.admin.storage.from(BUCKET).remove([path]);
    return { ok: false, message: "That file isn't a picture we can use. Try another." };
  }
  const newUrl = ctx.admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  const using = await formsUsing(ctx, file.url);
  const { data: changed, error } = await ctx.admin.rpc("brand_replace_url", {
    p_home: ctx.workspace.id,
    p_old: file.url,
    p_new: newUrl,
  });
  if (error) return { ok: false, message: "Couldn't replace it. Try again." };
  // The old file stays: live versions keep showing it until republished.
  await ctx.admin
    .from("media_files")
    .update({
      storage_path: path,
      url: newUrl,
      mime_type: meta.mime,
      size_bytes: meta.size,
      width: meta.width,
      height: meta.height,
      updated_at: new Date().toISOString(),
    })
    .eq("id", file.id);

  let published = 0;
  let notPublished = 0;
  if (publishAll) {
    const roles = new Map(ctx.workspaces.map((w) => [w.id, w]));
    for (const form of using.filter((f) => f.clean)) {
      const ws = roles.get(form.workspaceId);
      if (
        !ws ||
        !canEdit(ws.role) ||
        cannotCreate(ws) ||
        !(await hasPermission(ctx.supabase, ws.id, "publish"))
      ) {
        notPublished += 1;
        continue;
      }
      try {
        await publishForm(ctx.supabase, form.formId, ctx.admin, ctx.user.id);
        published += 1;
      } catch {
        notPublished += 1;
      }
    }
  }
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "brand_kit.file_replaced",
    target: { type: "media_file", id: file.id },
    metadata: { forms: changed ?? 0, published },
  });
  revalidatePath("/brand-kit");
  return { ok: true, changed: changed ?? 0, published, notPublished };
}

/** A template "for all my clients" (spec 1) is a brand-kit template now:
 * on shares it with every client workspace, off keeps it in the agency's
 * own workspace. */
export async function shareTemplateAction(
  templateId: string,
  on: boolean,
): Promise<{ ok: true } | Fail> {
  const ctx = await kitAdmin();
  if (!ctx) return NOT_ALLOWED;
  if (!uuid.safeParse(templateId).success) return { ok: false, message: "Not found." };
  const { data: template } = await ctx.admin
    .from("workspace_templates")
    .select("id, visibility")
    .eq("id", templateId)
    .eq("workspace_id", ctx.workspace.id)
    .maybeSingle();
  if (!template) return { ok: false, message: "Not found." };
  if (template.visibility === "private") {
    return { ok: false, message: "Share it with the workspace first." };
  }
  const { error } = await ctx.admin.from("brand_items").upsert(
    {
      agency_id: ctx.workspace.id,
      kind: "template",
      ref_id: template.id,
      share_scope: on ? "all" : "none",
      created_by: ctx.user.id,
    },
    { onConflict: "kind,ref_id" },
  );
  if (error) return { ok: false, message: "Couldn't change it. Try again." };
  if (on) {
    const { data: item } = await ctx.admin
      .from("brand_items")
      .select("id")
      .eq("kind", "template")
      .eq("ref_id", template.id)
      .single();
    if (item)
      await ctx.admin.from("brand_item_shares").delete().eq("brand_item_id", item.id);
  }
  revalidatePath("/templates");
  revalidatePath("/brand-kit");
  return { ok: true };
}

/** The picker (kit-m1): this workspace's own pictures and the ones its
 * agency shares. Workspaces outside an agency have no library. */
export async function mediaLibraryAction(): Promise<
  | { ok: true; own: BrandFile[]; shared: SharedFile[]; agencyName: string | null }
  | { ok: false }
> {
  const { supabase, workspace } = await getCurrentWorkspace();
  const admin = createAdminClient();
  if (!(await hasLibrary(admin, workspace.id))) return { ok: false };
  const [own, shared] = await Promise.all([
    ownFiles(supabase, workspace.id),
    workspace.kind === "client" ? sharedFilesIn(supabase, workspace.id) : [],
  ]);
  return { ok: true, own, shared, agencyName: shared[0]?.agencyName ?? null };
}

/** A picture uploaded in the builder joins the workspace's library, in
 * agencies and their clients. Elsewhere this does nothing. */
export async function registerUploadAction(
  path: string,
  filename: string,
): Promise<{ ok: true } | { ok: false }> {
  const { supabase, workspace, user } = await getCurrentWorkspace();
  if (!canEdit(workspace.role) || typeof path !== "string") return { ok: false };
  const match = new RegExp(
    `^${workspace.id}/([0-9a-f-]{36})/[0-9a-f-]{36}\\.(png|jpg|webp|gif)$`,
  ).exec(path);
  if (!match) return { ok: false };
  const admin = createAdminClient();
  if (!(await hasLibrary(admin, workspace.id))) return { ok: false };
  const { data: form } = await supabase
    .from("forms")
    .select("id")
    .eq("id", match[1])
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!form) return { ok: false };
  const meta = await inspectUpload(admin, path);
  if (!meta) return { ok: false };
  const { error } = await admin.from("media_files").insert({
    workspace_id: workspace.id,
    name: fileTitle(String(filename ?? "")),
    kind: guessMediaKind(meta.mime, meta.width, meta.height),
    storage_path: path,
    url: admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl,
    mime_type: meta.mime,
    size_bytes: meta.size,
    width: meta.width,
    height: meta.height,
    created_by: user.id,
  });
  return error ? { ok: false } : { ok: true };
}
