import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

/**
 * Whether this session still owes its second factor: the account has an
 * authenticator and the session passed neither it (aal2) nor one of the
 * account's recovery codes (bug list HF-01, migration 163). The extra
 * database call happens only for a session Supabase calls unfinished.
 */
export async function needsSecondFactor(
  supabase: SupabaseClient<Database>,
): Promise<boolean> {
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (data?.nextLevel !== "aal2" || data.currentLevel === "aal2") return false;
  const { data: recovered } = await supabase.rpc("mfa_session_recovered");
  return recovered !== true;
}
