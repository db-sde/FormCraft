import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

/**
 * The one place features ask "is this allowed?" (PRD §7). Values come
 * from the workspace's plan row plus its overrides — data, not code —
 * so changing what a plan includes never needs a deploy. Checked on the
 * server; the UI only reflects the answer.
 *
 * Numbers are limits (null = unlimited); booleans are features. These
 * defaults are the Free plan (pricing doc, 26 Nov 2026); the other plans
 * are in catalog.ts, and a unit test keeps the database's seed equal.
 */
export const ENTITLEMENT_DEFAULTS = {
  // Limits and monthly quotas.
  /** Fair-use review level, not a cap: responses are never refused. */
  responses_per_month: 5000 as number | null,
  members: 1 as number | null,
  upload_mb: 10 as number | null,
  storage_mb: 1000 as number | null,
  custom_domains: 0 as number | null,
  ai_credits_per_month: 0 as number | null,
  emails_per_month: 500 as number | null,
  address_lookups_per_month: 0 as number | null,
  /** Documents made from the owner's own templates a month (P3 spec
   * 29; spec 30's filled PDFs count too). */
  documents_per_month: 0 as number | null,
  /** Document templates per form (P3 spec 29). */
  document_templates_per_form: 0 as number | null,
  /** Fillable PDFs per form (P3 spec 30). */
  pdf_templates_per_form: 0 as number | null,
  approval_steps: 0 as number | null,
  approvers_per_step: 0 as number | null,
  /** Signing requests a month and signers per request (P3 spec 28). */
  signing_requests_per_month: 0 as number | null,
  signers_per_request: 0 as number | null,
  /** Automations (P3 spec 27): per form, steps each, runs a month. */
  automations_per_form: 0 as number | null,
  automation_steps: 0 as number | null,
  automation_runs_per_month: 0 as number | null,
  /** Survey sends to contact lists (P3 spec 40): emails a day (invites
   * and reminders), contacts per list and lists. */
  survey_emails_per_day: 0 as number | null,
  contacts_per_list: 0 as number | null,
  contact_lists: 0 as number | null,
  /** Past responses brought in by one import (P3 spec 60). */
  import_responses_per_import: 0 as number | null,
  recording_seconds: 60 as number | null,
  booking_types: 1 as number | null,
  api_requests_per_minute: 60 as number | null,
  /** The API's token bucket size: how many requests may come at once. */
  api_burst: 100 as number | null,
  api_requests_per_day: 5000 as number | null,
  api_keys: 2 as number | null,
  /** Client workspaces an agency may run at once (P1 spec 1), before
   * extra slots it buys. */
  client_workspace_slots: 0 as number | null,
  /** Days unnamed versions stay in a form's version history (P3 spec
   * 50): 7 on Free and Starter, 90 on Pro, a year on Business and up. */
  version_history_days: 7 as number | null,
  // Features on every plan.
  popup_embeds: true,
  multilingual: true,
  scheduling: true,
  slack: true,
  payments: true,
  api_access: true,
  // Starter and up.
  remove_branding: false,
  custom_fonts: false,
  custom_seo: false,
  email_templates: false,
  confirmation_emails: false,
  tracking_pixels: false,
  calendar_sync: false,
  business_apps: false,
  partial_responses: false,
  advanced_analytics: false,
  pdf_documents: false,
  ai_form_tools: false,
  folders: false,
  /** A Calendly or Cal.com booking page on an ending (P2.16; bug list
   * HF-10: Starter and up). */
  ending_scheduler: false,
  // Pro and up.
  advanced_pixels: false,
  team_hosts: false,
  crm: false,
  ai_insights: false,
  advanced_reports: false,
  /** Time per question, drop-off by device and the question detail
   * (Formflow features, stage 1). Drop-off per question is Starter's,
   * under advanced_analytics. */
  step_timing: false,
  /** Meta Conversions API: Lead and Purchase from the server too
   * (Formflow features, stage 3). The browser pixel stays on Starter. */
  meta_capi: false,
  response_workflow: false,
  submission_editing: false,
  respondent_edits: false,
  team_notifications: false,
  block_library: false,
  advanced_logic: false,
  data_lookups: false,
  dynamic_themes: false,
  embed_controls: false,
  ending_media: false,
  ab_testing: false,
  email_otp: false,
  lead_checks: false,
  shared_reports: false,
  /** Restrict a form by country (P3 spec 54). */
  country_rules: false,
  /** Exit-intent popups (P3 spec 52). */
  exit_intent: false,
  quiz_timer: false,
  quiz_extra_time_links: false,
  outcome_quiz: false,
  /** Points and badges while answering (P3 spec 58). */
  game_points: false,
  /** Spin-the-wheel and scratch-card rewards (P3 spec 58). */
  reward_games: false,
  document_templates: false,
  approvals: false,
  signatures: false,
  automations: false,
  survey_sends: false,
  /** Recurring surveys (P3 spec 42). */
  recurring_surveys: false,
  /** Abandoned-form recovery emails (P3 spec 62). */
  recovery_emails: false,
  /** Live editing by several people at once, cursors and comments in
   * the builder (P3 spec 50). Presence and history are on every plan. */
  co_editing: false,
  /** Lead enrichment from a work email (P3 spec 59). */
  lead_enrichment: false,
  /** AI chat-agent forms (P3 spec 51). */
  ai_chat_forms: false,
  automation_waits: false,
  custom_smtp: false,
  respondent_portal: false,
  /** Past responses from another tool's API (P3 spec 60). */
  import_responses: false,
  /** "Keep bringing in new responses" after an import (P3 spec 60). */
  import_sync: false,
  encrypted_forms: false,
  consent_certificates: false,
  custom_code: false,
  multiple_workspaces: false,
  granular_permissions: false,
  // Business.
  audit_log: false,
  security_controls: false,
  auto_deletion: false,
  sso: false,
  scim: false,
  // Agency.
  /** Client workspaces, client logins and handing a workspace over (P1
   * spec 1). */
  client_workspaces: false,
  /** No Haikuform anywhere a respondent or client user looks (P1 spec 3). */
  white_label: false,
};

export type Entitlements = typeof ENTITLEMENT_DEFAULTS;
export type Feature = {
  [K in keyof Entitlements]: Entitlements[K] extends boolean ? K : never;
}[keyof Entitlements];
export type Limit = Exclude<keyof Entitlements, Feature>;

export type WorkspacePlan = {
  planId: string;
  planName: string;
  entitlements: Entitlements;
  /** On a trial of this plan (granted by Haikuform staff) until then. */
  trialEndsAt?: string | null;
};

/** Plan values over the defaults, overrides over both; values of the
 * wrong type are ignored rather than trusted. */
export function resolveEntitlements(
  planValues: unknown,
  overrides: unknown,
): Entitlements {
  const result = { ...ENTITLEMENT_DEFAULTS } as Record<string, unknown>;
  for (const source of [planValues, overrides]) {
    if (!source || typeof source !== "object" || Array.isArray(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (!(key in ENTITLEMENT_DEFAULTS)) continue;
      const fallback = ENTITLEMENT_DEFAULTS[key as keyof Entitlements];
      if (
        typeof fallback === "boolean"
          ? typeof value === "boolean"
          : value === null || (typeof value === "number" && value >= 0)
      ) {
        result[key] = value;
      }
    }
  }
  return result as Entitlements;
}

export async function getWorkspacePlan(
  supabase: Client,
  workspaceId: string,
): Promise<WorkspacePlan> {
  const { data, error } = await supabase
    .from("workspaces")
    .select(
      "plan_id, entitlement_overrides, trial_ends_at, plans!workspaces_plan_id_fkey(name, entitlements)",
    )
    .eq("id", workspaceId)
    .single();
  if (error) throw error;
  const plan = data.plans as { name: string; entitlements: unknown } | null;
  return {
    planId: data.plan_id,
    planName: plan?.name ?? "Free",
    entitlements: resolveEntitlements(plan?.entitlements, data.entitlement_overrides),
    trialEndsAt: data.trial_ends_at,
  };
}

export function hasFeature(entitlements: Entitlements, feature: Feature): boolean {
  return entitlements[feature];
}

/** Whether `used + adding` stays within a limit (null = unlimited). */
export function withinLimit(
  entitlements: Entitlements,
  limit: Limit,
  used: number,
  adding = 1,
): boolean {
  const max = entitlements[limit];
  return max === null || used + adding <= max;
}

export class EntitlementError extends Error {
  constructor(
    readonly feature: keyof Entitlements,
    message: string,
  ) {
    super(message);
    this.name = "EntitlementError";
  }
}

const FEATURE_NAMES: Record<Feature, string> = {
  popup_embeds: "Popup and button embeds",
  multilingual: "Multiple languages",
  scheduling: "Bookings",
  slack: "Slack, Teams and Discord alerts",
  payments: "Payments",
  api_access: "The API",
  remove_branding: "Removing the Haikuform badge",
  custom_fonts: "Custom CSS and uploaded fonts",
  custom_seo: "Custom link previews and search settings",
  email_templates: "Custom email templates",
  confirmation_emails: "Confirmation emails",
  tracking_pixels: "Google Analytics, Tag Manager and Meta pixels",
  calendar_sync: "Google Calendar sync",
  business_apps:
    "HubSpot, Mailchimp, Brevo, ActiveCampaign, MailerLite, Airtable, Notion, Google Drive, Supabase, Coda, Segment and Mixpanel",
  partial_responses: "Unfinished responses",
  advanced_analytics: "Drop-off, sources and score analytics",
  pdf_documents: "PDF documents",
  ai_form_tools: "AI form writing and editing",
  folders: "Folders",
  ending_scheduler: "Booking pages on endings",
  advanced_pixels: "LinkedIn and TikTok pixels",
  team_hosts: "Team booking hosts",
  crm: "Salesforce, Zoho CRM, Pipedrive, Freshsales, LeadSquared and Close",
  ai_insights: "AI response insights",
  advanced_reports: "Cross-tabs, leads and 360° reports",
  step_timing: "Time per question and drop-off by device",
  meta_capi: "Meta Conversions API",
  response_workflow: "Response status, assignees and comments",
  submission_editing: "Editing submitted answers",
  respondent_edits: "Edit links for respondents",
  team_notifications: "Teammate email rules and digests",
  block_library: "The shared question-block library",
  advanced_logic: "Random groups, adaptive and progressive questions",
  data_lookups: "External data lookups",
  dynamic_themes: "Themes by link",
  embed_controls: "Embed allowlist and kiosk mode",
  ending_media: "Media blocks on endings",
  ab_testing: "A/B tests",
  email_otp: "Email verification codes",
  lead_checks: "Mail-server, throwaway and team-address checks",
  shared_reports: "Shareable results reports",
  country_rules: "Restricting by country",
  exit_intent: "Exit-intent popups",
  quiz_timer: "Quiz timer",
  quiz_extra_time_links: "Extra-time links for quizzes",
  outcome_quiz: "Outcome quizzes",
  game_points: "Points and badges",
  reward_games: "Spin-the-wheel and scratch-card rewards",
  document_templates: "Documents from your own templates",
  approvals: "Approvals",
  signatures: "E-signature workflows",
  automations: "Automations",
  survey_sends: "Email surveys to a contact list",
  recurring_surveys: "Recurring surveys",
  recovery_emails: "Recovery emails",
  co_editing: "Co-editing in the builder",
  lead_enrichment: "Lead enrichment",
  ai_chat_forms: "AI chat-agent forms",
  automation_waits: "Scheduled automations and Wait steps",
  custom_smtp: "Your own SMTP server",
  respondent_portal: "Respondent portal",
  import_responses: "Importing past responses",
  import_sync: "Bringing in new responses after an import",
  encrypted_forms: "Encrypted forms",
  consent_certificates: "Consent certificates",
  custom_code: "Custom code and HTML blocks",
  multiple_workspaces: "More than one workspace",
  granular_permissions: "Granular permissions",
  audit_log: "The audit log",
  security_controls: "Workspace security settings",
  auto_deletion: "Automatic deletion of old responses",
  sso: "Single sign-on",
  scim: "SCIM provisioning",
  client_workspaces: "Client workspaces",
  white_label: "White-label",
};

/** Throws when the workspace's plan doesn't include a feature. */
export async function requireFeature(
  supabase: Client,
  workspaceId: string,
  feature: Feature,
): Promise<void> {
  const { entitlements } = await getWorkspacePlan(supabase, workspaceId);
  if (!entitlements[feature])
    throw new EntitlementError(feature, notOnPlanMessage(feature));
}

/** Null when the workspace's plan includes the feature; otherwise what to
 * tell the person (for server actions: `if (blocked) return …`). */
export async function planBlocks(
  supabase: Client,
  workspaceId: string,
  feature: Feature,
): Promise<string | null> {
  const { entitlements } = await getWorkspacePlan(supabase, workspaceId);
  return entitlements[feature] ? null : notOnPlanMessage(feature);
}

/** Feature names that take "isn't" ("Editing submitted answers isn't…");
 * every other name is plural ("A/B tests aren't…"). Listed rather than
 * guessed from the last letter (QA FC15-14, FC15-57, FC15-62). */
const SINGULAR_FEATURES = new Set<Feature>([
  "slack",
  "api_access",
  "remove_branding",
  "calendar_sync",
  "ai_form_tools",
  "meta_capi",
  "submission_editing",
  "block_library",
  "multiple_workspaces",
  "audit_log",
  "auto_deletion",
  "sso",
  "scim",
  // P3 (bug list HF-110): "Restricting by country isn't included…"
  "country_rules",
  "quiz_timer",
  "co_editing",
  "lead_enrichment",
  "custom_smtp",
  "respondent_portal",
  "import_responses",
  "import_sync",
  "white_label",
]);

/** "isn't" or "aren't", for a feature's name. */
export function featureVerb(feature: Feature): "isn't" | "aren't" {
  return SINGULAR_FEATURES.has(feature) ? "isn't" : "aren't";
}

/** "A/B tests aren't included in your plan. Available on Pro and up." */
export function notOnPlanMessage(feature: Feature): string {
  return `${FEATURE_NAMES[feature]} ${featureVerb(feature)} included in your plan. ${MINIMUM_PLAN_HINT[feature]}`;
}

/** Which plan a feature starts on, for the messages above (catalog.ts
 * decides; a unit test keeps this equal to it). */
export const MINIMUM_PLAN_HINT: Record<Feature, string> = {
  popup_embeds: "",
  multilingual: "",
  scheduling: "",
  slack: "",
  payments: "",
  api_access: "",
  remove_branding: "Available on Starter and up.",
  custom_fonts: "Available on Starter and up.",
  custom_seo: "Available on Starter and up.",
  email_templates: "Available on Starter and up.",
  confirmation_emails: "Available on Starter and up.",
  tracking_pixels: "Available on Starter and up.",
  calendar_sync: "Available on Starter and up.",
  business_apps: "Available on Starter and up.",
  partial_responses: "Available on Starter and up.",
  advanced_analytics: "Available on Starter and up.",
  pdf_documents: "Available on Starter and up.",
  ai_form_tools: "Available on Starter and up.",
  folders: "Available on Starter and up.",
  ending_scheduler: "Available on Starter and up.",
  advanced_pixels: "Available on Pro and up.",
  team_hosts: "Available on Pro and up.",
  crm: "Available on Pro and up.",
  ai_insights: "Available on Pro and up.",
  advanced_reports: "Available on Pro and up.",
  step_timing: "Available on Pro and up.",
  meta_capi: "Available on Pro and up.",
  response_workflow: "Available on Pro and up.",
  submission_editing: "Available on Pro and up.",
  respondent_edits: "Available on Starter and up.",
  team_notifications: "Available on Pro and up.",
  block_library: "Available on Pro and up.",
  advanced_logic: "Available on Pro and up.",
  data_lookups: "Available on Pro and up.",
  dynamic_themes: "Available on Pro and up.",
  embed_controls: "Available on Pro and up.",
  ending_media: "Available on Pro and up.",
  ab_testing: "Available on Pro and up.",
  email_otp: "Available on Pro and up.",
  lead_checks: "Available on Pro and up.",
  shared_reports: "Available on Pro and up.",
  country_rules: "Available on Pro and up.",
  exit_intent: "Available on Starter and up.",
  quiz_timer: "Available on Starter and up.",
  quiz_extra_time_links: "Available on Pro and up.",
  outcome_quiz: "Available on Starter and up.",
  game_points: "Available on Starter and up.",
  reward_games: "Available on Pro and up.",
  document_templates: "Available on Pro and up.",
  approvals: "Available on Pro and up.",
  signatures: "Available on Pro and up.",
  automations: "Available on Starter and up.",
  survey_sends: "Available on Starter and up.",
  recurring_surveys: "Available on Pro and up.",
  recovery_emails: "Available on Pro and up.",
  co_editing: "Available on Pro and up.",
  lead_enrichment: "Available on Pro and up.",
  ai_chat_forms: "Available on Pro and up.",
  automation_waits: "Available on Pro and up.",
  custom_smtp: "Available on Pro and up.",
  respondent_portal: "Available on Business and up.",
  import_responses: "Available on Starter and up.",
  import_sync: "Available on Pro and up.",
  encrypted_forms: "Available on Business and up.",
  consent_certificates: "Available on Business and up.",
  custom_code: "Available on Business and up.",
  multiple_workspaces: "Available on Pro and up.",
  granular_permissions: "Available on Pro and up.",
  audit_log: "Available on Business and up.",
  security_controls: "Available on Business and up.",
  auto_deletion: "Available on Business and up.",
  sso: "Available on Business and up.",
  scim: "Available on Business and up.",
  client_workspaces: "Available on the Agency plan.",
  white_label: "Available on the Agency plan.",
};

/** "Starter", "Pro" or "Business": the plan a feature starts on, for a
 * plan badge (other screens §7). Null when every plan has it. */
export function minimumPlan(feature: Feature): string | null {
  return /on (?:the )?(\w+)/.exec(MINIMUM_PLAN_HINT[feature])?.[1] ?? null;
}

export function featureName(feature: Feature): string {
  return FEATURE_NAMES[feature];
}
