import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { hashExtraTimeToken, newExtraTimeToken } from "./attempts";
import type { ExtraFactor } from "./timer";

type Client = SupabaseClient<Database>;

/** Extra-time links (P3 spec 49, Pro): one attempt each, for a named
 * person. Only the token's hash is kept; the link is shown once. */
export const MAX_EXTRA_TIME_LINKS = 200;
export const EXTRA_LINKS_FULL = `A form can have up to ${MAX_EXTRA_TIME_LINKS} extra-time links. Revoke some to make more.`;

export async function createExtraTimeLink(
  admin: Client,
  input: {
    workspaceId: string;
    formId: string;
    label: string;
    factor: ExtraFactor;
    createdBy: string;
  },
): Promise<{ ok: true; id: string; token: string } | { ok: false; message: string }> {
  const token = newExtraTimeToken();
  const { data, error } = await admin
    .from("quiz_extra_time_links")
    .insert({
      workspace_id: input.workspaceId,
      form_id: input.formId,
      label: input.label,
      factor: input.factor,
      token_hash: hashExtraTimeToken(token),
      created_by: input.createdBy,
    })
    .select("id")
    .single();
  if (error) {
    if (/up to 200 extra-time links/i.test(error.message))
      return { ok: false, message: EXTRA_LINKS_FULL };
    throw error;
  }
  return { ok: true, id: data.id, token };
}

/** Turns a link off. Attempts it already started keep their time. */
export async function revokeExtraTimeLink(
  admin: Client,
  workspaceId: string,
  formId: string,
  linkId: string,
): Promise<boolean> {
  const { data, error } = await admin
    .from("quiz_extra_time_links")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", linkId)
    .eq("workspace_id", workspaceId)
    .eq("form_id", formId)
    .is("revoked_at", null)
    .select("id");
  if (error) throw error;
  return (data ?? []).length > 0;
}
