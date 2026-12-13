import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { endpointName } from "@/domains/trash";
import { appInfo } from "@/domains/connectors/catalog";
import { PaymentConfig } from "@/domains/payments/config";
import { THEME_ASSETS_BUCKET } from "@/domains/uploads/cleanup";
export { archiveTitle, MOVE_ERRORS, moveErrorMessage } from "./move-shared";

type Client = SupabaseClient<Database>;

/**
 * Moving a form to another of the agency's workspaces (P1 spec 12,
 * part B). The database does the move in one transaction
 * (`public.move_form`); this words what it turned off and carries
 * across the pictures and brand theme that were only in the old
 * workspace.
 */

export type MoveResult = {
  archive_form_id: string | null;
  responses_left: number;
  webhooks: { kind: string; url: string; config: Json }[];
  connectors: string[];
  lookups: string[];
  sheets: boolean;
  meta_capi: boolean;
  payment_provider: string | null;
  redirects: number;
  redirect_to: string;
};

const PROVIDER_NAME: Record<string, string> = { stripe: "Stripe", razorpay: "Razorpay" };

export function paymentName(config: unknown): string | null {
  const parsed = PaymentConfig.safeParse(config);
  return parsed.success ? (PROVIDER_NAME[parsed.data.provider] ?? null) : null;
}

/** "Google Sheets", "Razorpay", "Webhook to hooks.example.com"… for the
 * form's reconnect note. */
export function turnedOffNames(result: MoveResult, payment: string | null): string[] {
  const names: string[] = [];
  if (result.sheets) names.push("Google Sheets");
  if (payment) names.push(payment);
  for (const hook of result.webhooks) names.push(endpointName(hook));
  for (const provider of result.connectors)
    names.push(appInfo(provider)?.label ?? provider);
  for (const lookup of result.lookups) names.push(`Data lookup “${lookup}”`);
  if (result.meta_capi) names.push("Meta Conversions API");
  return [...new Set(names)];
}

/** A slug for the archive left behind: the form's, marked as moved. */
export function archiveSlug(slug: string): string {
  return `${slug.slice(0, 66)}-moved-${crypto.randomUUID().slice(0, 6)}`;
}

/** Theme-assets addresses in a schema that live in a workspace's folder. */
export function workspaceAssetUrls(schemaText: string, workspaceId: string): string[] {
  const pattern = new RegExp(
    `https?://[^"\\s]+/storage/v1/object/public/${THEME_ASSETS_BUCKET}/${workspaceId}/[0-9a-z-]{7,36}/[0-9a-f-]{36}\\.(?:png|jpg|webp|gif)`,
    "g",
  );
  return [...new Set(schemaText.match(pattern) ?? [])];
}

/** Which of a form's own pictures and brand theme a target workspace
 * wouldn't see: they're copied across on a move. */
export async function itemsToCopy(
  admin: Client,
  draft: { schema: Json },
  sourceId: string,
  targetId: string,
): Promise<{ urls: string[]; themeId: string | null }> {
  const text = JSON.stringify(draft.schema);
  const urls = workspaceAssetUrls(text, sourceId);
  const themeId =
    (draft.schema as { theme?: { brandThemeId?: string } } | null)?.theme?.brandThemeId ??
    null;
  const { data: visible } = await admin.rpc("brand_items_in", { p_workspace: targetId });
  const sharedFiles = (visible ?? [])
    .filter((i) => i.kind === "file")
    .map((i) => i.ref_id);
  const sharedThemes = new Set(
    (visible ?? []).filter((i) => i.kind === "theme").map((i) => i.ref_id),
  );
  const { data: sharedRows } = sharedFiles.length
    ? await admin.from("media_files").select("url").in("id", sharedFiles)
    : { data: [] };
  const sharedUrls = new Set((sharedRows ?? []).map((r) => r.url));
  let ownTheme: string | null = null;
  if (themeId && !sharedThemes.has(themeId)) {
    const { data: theme } = await admin
      .from("brand_themes")
      .select("id")
      .eq("id", themeId)
      .eq("workspace_id", sourceId)
      .maybeSingle();
    ownTheme = theme?.id ?? null;
  }
  return { urls: urls.filter((u) => !sharedUrls.has(u)), themeId: ownTheme };
}

/**
 * After a move: the form's pictures that were only in the old workspace
 * are copied into the new one's folder (and library, when they were in
 * the old one's), its brand theme too, and the draft points at the
 * copies. Copies of the old workspace's question blocks become ordinary
 * questions (blocks belong to a workspace). The live version keeps its
 * addresses until the next publish; the old files stay where they are.
 * Returns how many items were copied.
 */
export async function carryAcross(
  admin: Client,
  formId: string,
  sourceId: string,
  targetId: string,
  userId: string,
): Promise<number> {
  const { data: draft } = await admin
    .from("form_versions")
    .select("id, schema, revision")
    .eq("form_id", formId)
    .eq("status", "draft")
    .maybeSingle();
  if (!draft) return 0;
  const { urls, themeId } = await itemsToCopy(admin, draft, sourceId, targetId);
  const bucket = admin.storage.from(THEME_ASSETS_BUCKET);
  const swaps: [string, string][] = [];
  for (const url of urls) {
    const from = url.split(`/public/${THEME_ASSETS_BUCKET}/`)[1];
    const to = `${targetId}/${formId}/${from.split("/").pop()}`;
    const { error } = await bucket.copy(from, to);
    if (error && !/exists/i.test(error.message)) continue;
    const newUrl = bucket.getPublicUrl(to).data.publicUrl;
    swaps.push([url, newUrl]);
    const { data: file } = await admin
      .from("media_files")
      .select("name, kind, mime_type, size_bytes, width, height")
      .eq("storage_path", from)
      .maybeSingle();
    if (file) {
      await admin.from("media_files").upsert(
        {
          ...file,
          workspace_id: targetId,
          storage_path: to,
          url: newUrl,
          created_by: userId,
        },
        { onConflict: "storage_path", ignoreDuplicates: true },
      );
    }
  }
  let newThemeId: string | null = null;
  if (themeId) {
    const { data: theme } = await admin
      .from("brand_themes")
      .select("name, theme")
      .eq("id", themeId)
      .single();
    if (theme) {
      const { data: copy } = await admin
        .from("brand_themes")
        .insert({
          workspace_id: targetId,
          name: theme.name,
          theme: theme.theme,
          created_by: userId,
        })
        .select("id")
        .single();
      newThemeId = copy?.id ?? null;
    }
  }

  let text = JSON.stringify(draft.schema);
  for (const [from, to] of swaps) text = text.split(from).join(to);
  const schema = JSON.parse(text) as {
    theme?: { brandThemeId?: string };
    questions?: { block?: unknown }[];
  };
  if (themeId && schema.theme) {
    if (newThemeId) schema.theme.brandThemeId = newThemeId;
    else delete schema.theme.brandThemeId;
  }
  const blocks = (schema.questions ?? []).some((q) => q.block);
  for (const q of schema.questions ?? []) delete q.block;
  if (swaps.length || themeId || blocks) {
    await admin
      .from("form_versions")
      .update({ schema: schema as Json, revision: draft.revision + 1 })
      .eq("id", draft.id)
      .eq("revision", draft.revision);
  }
  return swaps.length + (newThemeId ? 1 : 0);
}

/** Booking questions name a booking type, which is the old workspace's:
 * they need one from the new workspace. */
export async function bookingTypeNames(
  admin: Client,
  schema: Json,
  sourceId: string,
): Promise<string[]> {
  const ids = (
    (schema as { questions?: { type?: string; settings?: { bookingTypeId?: string } }[] })
      ?.questions ?? []
  )
    .filter((q) => q.type === "booking" && q.settings?.bookingTypeId)
    .map((q) => q.settings!.bookingTypeId!);
  if (!ids.length) return [];
  const { data } = await admin
    .from("booking_types")
    .select("name")
    .eq("workspace_id", sourceId)
    .in("id", ids);
  return (data ?? []).map((b) => `Booking type “${b.name}”`);
}
