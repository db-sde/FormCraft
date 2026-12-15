import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

/**
 * Choices from a sheet (P2 spec 11) go with a duplicated form, paused
 * until the owner confirms the sheet there (Refresh now); the snapshot
 * keeps the copy working meanwhile. Prefill isn't copied: it has its own
 * link secret, set up per form. Templates never carry sources.
 */
export async function copyChoiceSources(
  admin: Client,
  fromFormId: string,
  toFormId: string,
  workspaceId: string,
): Promise<void> {
  const { data } = await admin
    .from("choice_sources")
    .select(
      "question_id, connection_id, provider, locator, mapping, refresh, snapshot, option_count, skipped_duplicates, refreshed_at",
    )
    .eq("form_id", fromFormId)
    .eq("workspace_id", workspaceId);
  if (!data?.length) return;
  await admin.from("choice_sources").insert(
    data.map((row) => ({
      ...row,
      form_id: toFormId,
      workspace_id: workspaceId,
      paused: true,
    })),
  );
}
