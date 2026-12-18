import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { Envelope } from "./crypto";
import { readEncryptionSettings } from "./rules";

type Client = SupabaseClient<Database>;

/**
 * Encrypted forms (P3 spec 38): what the Responses page needs for the
 * rows it shows, read with the viewer's own client (row-level security
 * decides): each response's encrypted questions and its ciphertext,
 * which only the reader's browser can open. `count` is the number of
 * questions the form encrypts now (0: nothing to show).
 */
export async function encryptedOnPage(
  supabase: Client,
  formId: string,
  responseIds: string[],
): Promise<{
  count: number;
  byResponse: Map<string, string[]>;
  envelopes: Record<string, Envelope | null>;
}> {
  const { data: form } = await supabase
    .from("forms")
    .select("encryption")
    .eq("id", formId)
    .maybeSingle();
  const settings = readEncryptionSettings(form?.encryption);
  const byResponse = new Map<string, string[]>();
  const envelopes: Record<string, Envelope | null> = {};
  if (!settings || responseIds.length === 0) return { count: 0, byResponse, envelopes };
  const { data } = await supabase
    .from("responses")
    .select("id, encrypted_question_ids, encrypted_payload")
    .in("id", responseIds)
    .not("encrypted_question_ids", "is", null);
  const asked = new Set<string>(settings.enabled ? settings.questionIds : []);
  for (const row of data ?? []) {
    const ids = row.encrypted_question_ids ?? [];
    ids.forEach((id) => asked.add(id));
    if (ids.length === 0) continue;
    byResponse.set(row.id, ids);
    envelopes[row.id] = (row.encrypted_payload as Envelope | null) ?? null;
  }
  const count =
    settings.enabled && settings.scope === "whole" ? Math.max(asked.size, 1) : asked.size;
  return {
    count: byResponse.size > 0 || settings.enabled ? count : 0,
    byResponse,
    envelopes,
  };
}
