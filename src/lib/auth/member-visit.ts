import "server-only";
import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/**
 * A signed-in member of the workspace that owns the form: their visits
 * aren't counted, and duplicate blocking never stops them, so they can
 * test (P1 spec 8). Only checked when the browser has a session cookie,
 * so respondents cost no extra request.
 */
export async function isWorkspaceMemberVisit(
  admin: SupabaseClient<Database>,
  workspaceId: string,
): Promise<boolean> {
  const store = await cookies();
  if (!store.getAll().some((c) => /^sb-.*-auth-token/.test(c.name))) return false;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;
  const { data } = await admin
    .from("workspace_members")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("user_id", user.id)
    .maybeSingle();
  return !!data;
}
