import "server-only";
import { supabaseEnv } from "@/lib/supabase/env";

/**
 * Whether "Continue with Google" can work (phone fixes P2-13): only once
 * the Google provider is switched on in the Supabase project, which is
 * the operator's to set up. Asks Supabase Auth's public settings, at most
 * every five minutes; any doubt means no button.
 */
export async function googleSignInEnabled(): Promise<boolean> {
  try {
    const res = await fetch(`${supabaseEnv.url}/auth/v1/settings`, {
      headers: { apikey: supabaseEnv.anonKey },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return false;
    const settings = (await res.json()) as { external?: { google?: boolean } };
    return settings.external?.google === true;
  } catch {
    return false;
  }
}
