import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { getWorkspacePlan, type Feature } from "@/domains/billing/entitlements";

type Client = SupabaseClient<Database>;

/**
 * Which plan feature each app needs (pricing doc): small-business apps
 * from Starter, sales CRMs from Pro, Google Calendar sync from Starter.
 * Checked when connecting and again before every sync, so a downgrade
 * stops them.
 */
export const CONNECTOR_PLAN_FEATURE: Record<string, Feature> = {
  hubspot: "business_apps",
  mailchimp: "business_apps",
  airtable: "business_apps",
  notion: "business_apps",
  google_drive: "business_apps",
  // P2 spec 11: choices and prefill from a sheet, Pro and up.
  google_sheets: "data_lookups",
  salesforce: "crm",
  // The provider's id is zoho_crm: under "zoho" alone it had no plan
  // check, so it connected on Starter (QA FC17-13).
  zoho: "crm",
  zoho_crm: "crm",
  pipedrive: "crm",
  google_calendar: "calendar_sync",
  // P2 spec 1: sales CRMs from Pro like the others; databases and
  // analytics from Starter like Airtable and Notion.
  freshsales: "crm",
  leadsquared: "crm",
  close: "crm",
  supabase: "business_apps",
  coda: "business_apps",
  segment: "business_apps",
  mixpanel: "business_apps",
  // P2 spec 2: email marketing from Starter, like Mailchimp.
  brevo: "business_apps",
  activecampaign: "business_apps",
  mailerlite: "business_apps",
};

export async function connectorAllowed(
  admin: Client,
  workspaceId: string,
  provider: string,
): Promise<boolean> {
  const feature = CONNECTOR_PLAN_FEATURE[provider];
  if (!feature) return true;
  return (await getWorkspacePlan(admin, workspaceId)).entitlements[feature];
}
