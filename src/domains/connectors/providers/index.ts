import type { LinkProvider } from "../links";
import { airtable } from "./airtable";
import { googleDrive } from "./google-drive";
import { mailchimp } from "./mailchimp";
import { notion } from "./notion";
import { pipedrive } from "./pipedrive";
import { salesforce } from "./salesforce";
import type { ProviderAdapter } from "./shared";
import { zoho } from "./zoho";
import { freshsales } from "./freshsales";
import { leadsquared } from "./leadsquared";
import { close } from "./close";
import { supabase } from "./supabase";
import { coda } from "./coda";
import { mixpanel, segment } from "./analytics";
import { brevo } from "./brevo";
import { activecampaign } from "./activecampaign";
import { mailerlite } from "./mailerlite";

/** The server half of each business app (importing registers their
 * `sync_response` actions). */
export const ADAPTERS: Record<LinkProvider, ProviderAdapter> = {
  airtable,
  salesforce,
  notion,
  mailchimp,
  zoho_crm: zoho,
  pipedrive,
  google_drive: googleDrive,
  freshsales,
  leadsquared,
  close,
  supabase,
  coda,
  segment,
  mixpanel,
  brevo,
  activecampaign,
  mailerlite,
};
