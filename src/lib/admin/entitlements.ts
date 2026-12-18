/**
 * Plan limits and features in words (admin handoff §5.3, §6). The keys
 * mirror private.entitlement_kinds() in the database, which checks every
 * value again; tests keep the two lists in step. Staff edit typed values
 * here, never JSON.
 */

export type Unit = "count" | "per_month" | "per_minute" | "per_day" | "mb" | "seconds";

type Limit = { kind: "limit"; label: string; unit: Unit };
type Feature = { kind: "feature"; label: string };
export type Entitlement = Limit | Feature;

export const ENTITLEMENTS: Record<string, Entitlement> = {
  responses_per_month: { kind: "limit", label: "Responses", unit: "per_month" },
  members: { kind: "limit", label: "Team members", unit: "count" },
  storage_mb: { kind: "limit", label: "File storage", unit: "mb" },
  upload_mb: { kind: "limit", label: "Largest file upload", unit: "mb" },
  custom_domains: { kind: "limit", label: "Custom domains", unit: "count" },
  ai_credits_per_month: { kind: "limit", label: "AI credits", unit: "per_month" },
  emails_per_month: { kind: "limit", label: "Emails sent", unit: "per_month" },
  address_lookups_per_month: {
    kind: "limit",
    label: "Address lookups",
    unit: "per_month",
  },
  documents_per_month: { kind: "limit", label: "Documents made", unit: "per_month" },
  document_templates_per_form: {
    kind: "limit",
    label: "Document templates per form",
    unit: "count",
  },
  pdf_templates_per_form: {
    kind: "limit",
    label: "Fillable PDFs per form",
    unit: "count",
  },
  approval_steps: { kind: "limit", label: "Approval steps", unit: "count" },
  approvers_per_step: { kind: "limit", label: "Approvers per step", unit: "count" },
  signing_requests_per_month: {
    kind: "limit",
    label: "Signing requests a month",
    unit: "count",
  },
  signers_per_request: { kind: "limit", label: "Signers per request", unit: "count" },
  automations_per_form: { kind: "limit", label: "Automations per form", unit: "count" },
  survey_emails_per_day: { kind: "limit", label: "Survey emails", unit: "per_day" },
  contacts_per_list: { kind: "limit", label: "Contacts per list", unit: "count" },
  contact_lists: { kind: "limit", label: "Contact lists", unit: "count" },
  automation_steps: { kind: "limit", label: "Steps per automation", unit: "count" },
  automation_runs_per_month: {
    kind: "limit",
    label: "Automation runs a month",
    unit: "count",
  },
  import_responses_per_import: {
    kind: "limit",
    label: "Responses brought in per import",
    unit: "count",
  },
  recording_seconds: { kind: "limit", label: "Longest recording", unit: "seconds" },
  booking_types: { kind: "limit", label: "Booking types", unit: "count" },
  api_keys: { kind: "limit", label: "API keys", unit: "count" },
  api_requests_per_minute: {
    kind: "limit",
    label: "API requests a minute",
    unit: "per_minute",
  },
  api_burst: { kind: "limit", label: "API burst", unit: "count" },
  api_requests_per_day: { kind: "limit", label: "API requests a day", unit: "per_day" },
  version_history_days: {
    kind: "limit",
    label: "Days of version history",
    unit: "count",
  },
  client_workspace_slots: {
    kind: "limit",
    label: "Client workspaces included",
    unit: "count",
  },
  remove_branding: { kind: "feature", label: "Remove Haikuform branding" },
  ai_form_tools: { kind: "feature", label: "AI form tools" },
  ai_insights: { kind: "feature", label: "AI insights" },
  popup_embeds: { kind: "feature", label: "Popup embeds" },
  multilingual: { kind: "feature", label: "Multiple languages" },
  scheduling: { kind: "feature", label: "Scheduling" },
  slack: { kind: "feature", label: "Slack" },
  payments: { kind: "feature", label: "Payments in forms" },
  api_access: { kind: "feature", label: "API access" },
  custom_fonts: { kind: "feature", label: "Custom fonts" },
  custom_seo: { kind: "feature", label: "Custom link previews" },
  email_templates: { kind: "feature", label: "Email templates" },
  confirmation_emails: { kind: "feature", label: "Confirmation emails" },
  tracking_pixels: { kind: "feature", label: "Tracking pixels" },
  advanced_pixels: { kind: "feature", label: "Advanced pixels" },
  calendar_sync: { kind: "feature", label: "Calendar sync" },
  business_apps: { kind: "feature", label: "Business apps" },
  partial_responses: { kind: "feature", label: "Partial responses" },
  advanced_analytics: { kind: "feature", label: "Advanced analytics" },
  advanced_reports: { kind: "feature", label: "Advanced reports" },
  step_timing: { kind: "feature", label: "Question timing" },
  meta_capi: { kind: "feature", label: "Meta Conversions API" },
  pdf_documents: { kind: "feature", label: "PDF documents" },
  folders: { kind: "feature", label: "Folders" },
  ending_scheduler: { kind: "feature", label: "Booking pages on endings" },
  team_hosts: { kind: "feature", label: "Team booking hosts" },
  crm: { kind: "feature", label: "Contacts (CRM)" },
  response_workflow: { kind: "feature", label: "Response workflow" },
  submission_editing: { kind: "feature", label: "Editing submissions" },
  respondent_edits: { kind: "feature", label: "Respondent edit links" },
  team_notifications: { kind: "feature", label: "Team notifications" },
  block_library: { kind: "feature", label: "Block library" },
  advanced_logic: { kind: "feature", label: "Advanced logic" },
  data_lookups: { kind: "feature", label: "Data lookups" },
  dynamic_themes: { kind: "feature", label: "Dynamic themes" },
  embed_controls: { kind: "feature", label: "Embed controls" },
  ending_media: { kind: "feature", label: "Media blocks on endings" },
  ab_testing: { kind: "feature", label: "A/B testing" },
  email_otp: { kind: "feature", label: "Email codes for respondents" },
  lead_checks: { kind: "feature", label: "Email and phone lead checks" },
  shared_reports: { kind: "feature", label: "Shareable results reports" },
  country_rules: { kind: "feature", label: "Restrict by country" },
  exit_intent: { kind: "feature", label: "Exit-intent popups" },
  quiz_timer: { kind: "feature", label: "Quiz timer" },
  quiz_extra_time_links: { kind: "feature", label: "Extra-time links for quizzes" },
  outcome_quiz: { kind: "feature", label: "Outcome quizzes" },
  game_points: { kind: "feature", label: "Points and badges" },
  reward_games: { kind: "feature", label: "Reward games (wheel, scratch card)" },
  document_templates: { kind: "feature", label: "Documents from own templates" },
  approvals: { kind: "feature", label: "Approvals" },
  signatures: { kind: "feature", label: "E-signature workflows" },
  automations: { kind: "feature", label: "Automations" },
  automation_waits: { kind: "feature", label: "Scheduled automations and Wait steps" },
  respondent_portal: { kind: "feature", label: "Respondent portal" },
  encrypted_forms: { kind: "feature", label: "Encrypted forms" },
  custom_smtp: { kind: "feature", label: "Your own SMTP server" },
  survey_sends: { kind: "feature", label: "Email surveys to a contact list" },
  recurring_surveys: { kind: "feature", label: "Recurring surveys" },
  recovery_emails: { kind: "feature", label: "Recovery emails" },
  co_editing: { kind: "feature", label: "Co-editing in the builder" },
  lead_enrichment: { kind: "feature", label: "Lead enrichment" },
  import_responses: { kind: "feature", label: "Import past responses" },
  import_sync: { kind: "feature", label: "Keep bringing in new responses" },
  ai_chat_forms: { kind: "feature", label: "AI chat-agent forms" },
  consent_certificates: { kind: "feature", label: "Consent certificates" },
  custom_code: { kind: "feature", label: "Custom code and HTML blocks" },
  multiple_workspaces: { kind: "feature", label: "Multiple workspaces" },
  granular_permissions: { kind: "feature", label: "Granular permissions" },
  audit_log: { kind: "feature", label: "Audit log" },
  security_controls: { kind: "feature", label: "Workspace security settings" },
  auto_deletion: { kind: "feature", label: "Automatic deletion" },
  sso: { kind: "feature", label: "Single sign-on" },
  scim: { kind: "feature", label: "SCIM provisioning" },
  client_workspaces: { kind: "feature", label: "Client workspaces" },
  white_label: { kind: "feature", label: "White-label" },
};

export const ENTITLEMENT_KEYS = Object.keys(ENTITLEMENTS);

/** The largest whole number the database accepts for a limit. */
export const LIMIT_MAX = 10_000_000;

/** A limit's value: a whole number, or null for unlimited. */
export type Value = number | null | boolean;
export type Values = Record<string, Value>;

export function label(key: string): string {
  return ENTITLEMENTS[key]?.label ?? key.replace(/_/g, " ");
}

const SUFFIX: Record<Unit, string> = {
  count: "",
  per_month: " a month",
  per_minute: " a minute",
  per_day: " a day",
  mb: "",
  seconds: "",
};

/** "10,000 a month", "20 GB", "Unlimited", "On". */
export function show(key: string, value: Value | undefined): string {
  const e = ENTITLEMENTS[key];
  if (value === undefined) return "Not set";
  if (typeof value === "boolean" || e?.kind === "feature") return value ? "On" : "Off";
  if (value === null) return "Unlimited";
  const unit = e?.kind === "limit" ? e.unit : "count";
  if (unit === "mb") return megabytes(value);
  if (unit === "seconds") return seconds(value);
  return `${value.toLocaleString("en-US")}${SUFFIX[unit]}`;
}

export function megabytes(mb: number): string {
  if (mb >= 1000) {
    const gb = mb / 1000;
    return `${gb.toLocaleString("en-US", { maximumFractionDigits: 1 })} GB`;
  }
  return `${mb.toLocaleString("en-US")} MB`;
}

function seconds(s: number): string {
  if (s >= 60 && s % 60 === 0) return `${s / 60} min`;
  return `${s.toLocaleString("en-US")} s`;
}

/** The unit an input asks in: storage in GB, uploads in MB. */
export function inputUnit(key: string): { label: string; factor: number } {
  const e = ENTITLEMENTS[key];
  if (key === "storage_mb") return { label: "GB", factor: 1000 };
  if (e?.kind === "limit" && e.unit === "mb") return { label: "MB", factor: 1 };
  if (e?.kind === "limit" && e.unit === "seconds") return { label: "seconds", factor: 1 };
  if (e?.kind === "limit" && e.unit !== "count")
    return { label: SUFFIX[e.unit].trim().replace(/^a /, "per "), factor: 1 };
  return { label: "", factor: 1 };
}

/** What a typed field holds: a problem to show under it, or the value. */
export function parseLimit(
  key: string,
  text: string,
): { ok: true; value: number } | { ok: false; error: string } {
  const { factor, label: unit } = inputUnit(key);
  const trimmed = text.trim().replace(/,/g, "");
  if (trimmed === "") return { ok: false, error: "Enter a number, or tick Unlimited." };
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0)
    return { ok: false, error: "Use a number of 0 or more." };
  const value = Math.round(n * factor * 1000) / 1000;
  if (!Number.isInteger(value))
    return {
      ok: false,
      error:
        factor > 1
          ? `Use whole MB (up to 3 decimals of ${unit}).`
          : "Use a whole number.",
    };
  if (value > LIMIT_MAX)
    return {
      ok: false,
      error: `That's above the most allowed (${show(key, LIMIT_MAX)}). Tick Unlimited instead.`,
    };
  return { ok: true, value };
}

/** A missing value reads as off (features) or unlimited (limits), as the
 * database's entitlement lookup treats it. */
export function normal(key: string, value: Value | undefined): Value {
  if (value === undefined) return ENTITLEMENTS[key]?.kind === "feature" ? false : null;
  return value;
}

/** Keys whose value differs between two sets, in display order. */
export function changedKeys(before: Values, after: Values): string[] {
  return ENTITLEMENT_KEYS.filter(
    (k) => k in after && normal(k, before[k]) !== normal(k, after[k]),
  );
}

/**
 * The overrides a workspace needs so that its plan plus overrides gives
 * exactly `wanted`: only what differs from the plan.
 */
export function overridesFor(plan: Values, wanted: Values): Values {
  const out: Values = {};
  for (const key of ENTITLEMENT_KEYS) {
    if (!(key in wanted)) continue;
    if ((plan[key] ?? null) !== wanted[key]) out[key] = wanted[key]!;
  }
  return out;
}

/** Limits first (most used first), then features, alphabetically by label. */
export function displayOrder(keys: string[]): string[] {
  const order = ENTITLEMENT_KEYS;
  return [...keys].sort((a, b) => {
    const ia = order.indexOf(a);
    const ib = order.indexOf(b);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
  });
}
