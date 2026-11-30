"use client";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { supabaseEnv } from "./env";

/**
 * Browser-side Supabase client, signed out. The session cookie is
 * HttpOnly (QA FC17-19), so nothing in the browser acts as the user:
 * anything that needs their rights goes through the server, which may
 * hand back a one-time token (a signed upload URL, say) for this client
 * to use. Uses the anon key only, never the service role key.
 */
export function createClient() {
  return createSupabaseClient<Database>(supabaseEnv.url, supabaseEnv.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
