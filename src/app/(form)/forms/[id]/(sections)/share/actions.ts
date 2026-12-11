"use server";

import { revalidatePath } from "next/cache";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { canEdit } from "@/domains/workspaces";
import { parseEmbedOrigins } from "@/domains/forms/embed-origins";
import { planBlocks } from "@/domains/billing/entitlements";
import { createApiKeyAction } from "@/app/(dashboard)/settings/api-key-actions";

type Result = { ok: true; origins: string[] | null } | { ok: false; message: string };

/** Which sites may embed this form (hardening, 2026-11-03). Null: any. */
export async function saveEmbedOriginsAction(
  formId: string,
  input: string | null,
): Promise<Result> {
  const parsed =
    input === null ? { ok: true as const, origins: null } : parseEmbedOrigins(input);
  if (!parsed.ok) return parsed;
  const { supabase, workspace } = await getCurrentWorkspace();
  if (parsed.origins !== null) {
    const blocked = await planBlocks(supabase, workspace.id, "embed_controls");
    if (blocked) return { ok: false, message: blocked };
  }
  if (!canEdit(workspace.role))
    return { ok: false, message: "You have view-only access." };
  const { data, error } = await supabase
    .from("forms")
    .update({ embed_origins: parsed.origins })
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .select("id");
  if (error || !data?.length)
    return { ok: false, message: "Couldn't save. Please try again." };
  revalidatePath(`/forms/${formId}/share`);
  return { ok: true, origins: parsed.origins };
}

/** A key for the WordPress plugin (P1 spec 6): read forms only, named
 * "WordPress – {site}", shown once. Owners and admins, as every key. */
export async function makeWordPressKeyAction(
  site: string,
): Promise<{ ok: true; key: string; name: string } | { ok: false; message: string }> {
  const host = siteHost(site);
  const name = host ? `WordPress – ${host}` : "WordPress";
  const result = await createApiKeyAction(name, ["forms:read"]);
  if (!result.ok) return result;
  if (!result.key)
    return { ok: false, message: "Couldn't create the key. Please try again." };
  return { ok: true, key: result.key, name };
}

/** "https://www.kiranrealty.com/blog" → "kiranrealty.com"; junk → "". */
function siteHost(input: string): string {
  const raw = input.trim().slice(0, 200);
  if (!raw) return "";
  try {
    const host = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname;
    return /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host)
      ? host.replace(/^www\./, "").toLowerCase()
      : "";
  } catch {
    return "";
  }
}
