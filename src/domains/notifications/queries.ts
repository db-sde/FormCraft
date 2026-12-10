import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

/** No row = enabled (opt-out model — most creators want the alert by
 * default; a row only ever exists to turn it off). */
export async function getNotificationsEnabled(
  supabase: Client,
  formId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("notification_settings")
    .select("enabled")
    .eq("form_id", formId)
    .maybeSingle();
  if (error) throw error;
  return data?.enabled ?? true;
}

export async function setNotificationsEnabled(
  supabase: Client,
  formId: string,
  enabled: boolean,
): Promise<void> {
  const { error } = await supabase
    .from("notification_settings")
    .upsert({ form_id: formId, enabled }, { onConflict: "form_id" });
  if (error) throw error;
}

/** The teammates who also get the form's new-response email. */
export async function getEmailRecipientIds(
  supabase: Client,
  formId: string,
): Promise<string[]> {
  const { data } = await supabase
    .from("notification_settings")
    .select("member_ids")
    .eq("form_id", formId)
    .maybeSingle();
  return data?.member_ids ?? [];
}

/** "Email me when it opens" (P1 spec 5); on unless turned off. */
export async function getOpeningEmailEnabled(
  supabase: Client,
  formId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("notification_settings")
    .select("opening_email")
    .eq("form_id", formId)
    .maybeSingle();
  if (error) throw error;
  return data?.opening_email ?? true;
}

export async function setOpeningEmailEnabled(
  supabase: Client,
  formId: string,
  enabled: boolean,
): Promise<void> {
  const { error } = await supabase
    .from("notification_settings")
    .upsert({ form_id: formId, opening_email: enabled }, { onConflict: "form_id" });
  if (error) throw error;
}
