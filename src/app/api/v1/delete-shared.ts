import type { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

/** `?permanent=true` (P1 spec 11): delete for good instead of Trash. */
export function wantsPermanent(request: NextRequest): boolean {
  return request.nextUrl.searchParams.get("permanent") === "true";
}

/** How Trash names a delete made with a key: "API key “Zapier”". */
export async function apiActorName(
  admin: SupabaseClient<Database>,
  keyId: string,
): Promise<string> {
  const { data } = await admin
    .from("api_keys")
    .select("name")
    .eq("id", keyId)
    .maybeSingle();
  return data?.name ? `API key “${data.name}”` : "API key";
}
