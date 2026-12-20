import { currentRequestId } from "@/lib/http/request-id";
import { resolveClientIp } from "@/lib/http/ip";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

/**
 * Audit log (PRD P3.14): security and admin actions — who, what, on
 * what, when — with non-sensitive metadata only (ids, names, roles;
 * never answers, tokens or keys). Writing never throws and never blocks
 * the action it records. Service-role client.
 */

export type AuditAction =
  | "form.published"
  | "form.unpublished"
  | "form.deleted"
  | "form.archived"
  | "form.restored"
  | "form.seo_changed"
  | "brand_theme.saved"
  | "brand_theme.deleted"
  | "brand_kit.file_added"
  | "brand_kit.file_removed"
  | "brand_kit.file_replaced"
  | "brand_kit.shared"
  | "form.moved"
  | "email_template.saved"
  | "email_template.reset"
  | "billing.checkout_started"
  | "billing.subscription_changed"
  | "billing.subscription_cancelled"
  | "feature_flag.changed"
  | "form.version_restored"
  | "form.availability_changed"
  | "form.password_set"
  | "form.password_removed"
  | "form.captcha_changed"
  | "form.kiosk_changed"
  | "form.duplicate_blocking_changed"
  | "form.response_edits_changed"
  | "form.consent_certificates_changed"
  | "response.edit_link_reissued"
  | "response.edits_stopped"
  | "response.deleted"
  // P1 spec 11: Trash.
  | "form.restored_from_trash"
  | "form.deleted_forever"
  | "folder.deleted"
  | "folder.restored"
  | "folder.deleted_forever"
  | "response.restored"
  | "response.deleted_forever"
  | "trash.emptied"
  | "support.status_changed"
  | "support.plan_changed"
  | "support.form_paused"
  | "support.form_resumed"
  | "support.trial_started"
  | "support.trial_ended"
  | "support.trial_converted"
  // P2 spec 7: custom code (with a diff), and staff turning it off.
  | "custom_code.changed"
  | "support.custom_code_off"
  | "support.custom_code_on"
  | "response.answer_corrected"
  | "payment.refunded"
  | "template.created"
  | "template.deleted"
  | "block.created"
  | "block.version_published"
  | "block.restored"
  | "block.archived"
  | "block.deleted"
  | "experiment.started"
  | "experiment.stopped"
  | "member.invited"
  | "member.joined"
  | "member.role_changed"
  | "member.removed"
  | "member.left"
  | "invitation.revoked"
  | "invitation.resent"
  | "invitation.link_copied"
  | "integration.connected"
  | "integration.disconnected"
  | "integration.secret_rotated"
  | "integration.secret_revealed"
  | "integration.headers_changed"
  | "api_key.created"
  | "api_key.revoked"
  | "api.hook_created"
  | "api.hook_deleted"
  | "domain.added"
  | "domain.verified"
  | "domain.removed"
  | "export.responses"
  | "export.leads"
  | "plan.changed"
  | "retention.changed"
  | "retention.purged"
  | "permissions.changed"
  | "security.sso_changed"
  | "security.scim_token_created"
  | "security.scim_token_revoked"
  | "privacy.data_exported"
  | "privacy.data_deleted"
  | "security.mfa_enabled"
  | "security.mfa_disabled"
  | "security.recovery_code_used"
  // P1 spec 1: client workspaces (written in the agency's own workspace,
  // with the agency's and the client's names).
  | "agency.client_created"
  | "agency.client_archived"
  | "agency.client_restored"
  | "agency.client_deleted"
  | "agency.client_attached"
  | "agency.handover_started"
  | "agency.handover_cancelled"
  | "agency.handover_resent"
  | "agency.handover_link_copied"
  | "agency.handover_declined"
  | "agency.handover_accepted"
  | "agency.slots_changed"
  | "agency.access_changed"
  | "agency.settings_changed"
  | "workspace.white_label_changed"
  | "workspace.email_domain_added"
  | "workspace.email_domain_removed"
  | "workspace.email_domain_resumed"
  | "workspace.app_host_added"
  | "workspace.app_host_removed"
  // P2 spec 9: shareable results reports.
  | "report.created"
  | "report.shared"
  | "report.access_changed"
  | "report.text_shown"
  | "report.link_turned_off"
  | "report.new_link"
  | "report.deleted"
  | "form.test_link_created"
  | "form.extra_time_link_created"
  | "form.extra_time_link_revoked"
  | "form.country_rule_changed"
  | "form.test_link_revoked"
  | "form.test_responses_cleared"
  | "form.outcomes_recalculated"
  // P3 spec 57: the workspace's lists for dependent dropdowns.
  | "choice_list.saved"
  | "choice_list.deleted"
  | "document_template.saved"
  | "document_template.deleted"
  | "document_template.key_renamed"
  | "document.made_again"
  | "pdf_template.uploaded"
  | "pdf_template.saved"
  | "pdf_template.deleted"
  | "pdf_template.form_made"
  | "approval_flow.saved"
  | "approval.decided"
  | "approval.bulk_approved"
  | "approval.override_approved"
  | "approval.override_cancelled"
  | "signing_setup.saved"
  | "signature.sent_by_hand"
  | "signature.voided"
  | "signature.email_changed"
  | "signature.resent"
  | "signature.email_resent"
  | "signature.downloaded"
  // P3 spec 27: automations.
  | "automation.saved"
  | "automation.deleted"
  | "automation.turned_on"
  | "automation.turned_off"
  | "automation.resumed"
  | "automation.retried"
  | "automation.retried_all"
  // P3 spec 31: respondent portal.
  | "portal.saved"
  | "portal.turned_on"
  | "portal.turned_off"
  | "portal.forms_changed"
  | "portal.signed_everyone_out"
  // P3 spec 39: custom SMTP.
  | "smtp.saved"
  | "smtp.turned_off"
  | "smtp.tested"
  | "smtp.failing"
  | "smtp.working"
  | "smtp.resent"
  | "contacts.imported"
  | "contacts.exported"
  | "contacts.deleted"
  | "survey_send.started"
  | "survey_send.paused"
  | "survey_send.resumed"
  | "survey_send.cancelled"
  | "survey_send.exported"
  | "survey_schedule.started"
  | "survey_schedule.paused"
  | "survey_schedule.resumed"
  | "survey_schedule.ended"
  | "recovery.turned_on"
  | "recovery.turned_off"
  | "recovery.changed"
  | "recovery.unfinished_deleted"
  // P3 spec 50: the builder's version history.
  | "form_history.restored"
  | "form_history.deleted"
  // P3 spec 59: lead enrichment.
  | "enrichment.settings_changed"
  | "enrichment.key_connected"
  | "enrichment.key_removed"
  | "enrichment.looked_up_again"
  // P3 spec 58: reward games.
  | "reward.settings_saved"
  | "reward.odds_changed"
  | "reward.game_started"
  | "reward.game_stopped"
  | "reward.legal_ticked"
  | "reward.codes_added"
  // P3 spec 60: importing forms from other tools.
  | "import.started"
  | "import.resumed"
  | "import.undone"
  | "import.sync_stopped"
  // P3 spec 51: a form's chat agent.
  | "form.chat_style_changed"
  // P3 spec 38: encrypted forms (never keys, passphrases or answers).
  | "encryption.key_set_up"
  | "encryption.passphrase_changed"
  | "encryption.key_restored"
  | "encryption.key_reset"
  | "encryption.turned_on"
  | "encryption.turned_off"
  | "encryption.settings_changed"
  | "encryption.access_shared"
  | "encryption.access_removed"
  | "encryption.key_rotated"
  | "encryption.exported"
  // P2 spec 13: sign-ins, workspace security and the log itself.
  | "auth.signed_in"
  | "auth.sign_in_failed"
  | "auth.signed_out"
  | "security.mfa_required_changed"
  | "security.session_length_changed"
  | "security.sessions_ended"
  | "security.invite_domains_changed"
  | "member.invite_blocked"
  | "audit.exported";

export type AuditEntry = {
  workspaceId: string;
  actorId: string | null;
  action: AuditAction;
  target?: { type: string; id: string };
  metadata?: Record<string, string | number | boolean | null>;
  /** Why it was done, in the person's own words (a plan override, a
   * privacy erasure). Never answers or secrets. */
  reason?: string | null;
  /** How it went: refused and failed attempts are worth recording too. */
  outcome?: "succeeded" | "failed" | "denied";
  /** The request that did it; the current one when left out. */
  requestId?: string | null;
  /** Who did it: a person (the default), an API key or Haikuform itself
   * (a job). Staff access is written by the database. */
  actorType?: "user" | "api_key" | "system";
  /** The person's email at the time, so the entry still reads after
   * they've left or changed it. */
  actorEmail?: string | null;
};

/** Where the current request came from: the client's address and
 * browser. Nulls outside a request (a job, a script, a test). */
export async function requestOrigin(): Promise<{
  ip: string | null;
  userAgent: string | null;
}> {
  try {
    const { headers } = await import("next/headers");
    const h = await headers();
    const ip = resolveClientIp((name) => h.get(name));
    return {
      ip: ip === "unknown" ? null : ip,
      userAgent: h.get("user-agent")?.slice(0, 400) || null,
    };
  } catch {
    return { ip: null, userAgent: null };
  }
}

export async function audit(admin: Client, entry: AuditEntry): Promise<void> {
  try {
    const requestId =
      entry.requestId === undefined ? await currentRequestId() : entry.requestId;
    const origin = await requestOrigin();
    const actorType =
      entry.actorType ??
      (entry.metadata?.apiKeyId ? "api_key" : entry.actorId ? "user" : "system");
    await admin.from("audit_logs").insert({
      actor_type: actorType,
      actor_email: entry.actorEmail?.slice(0, 320) ?? null,
      ip: origin.ip,
      user_agent: origin.userAgent,
      workspace_id: entry.workspaceId,
      actor_id: entry.actorId,
      action: entry.action,
      target_type: entry.target?.type ?? null,
      target_id: entry.target?.id ?? null,
      metadata: (entry.metadata ?? {}) as Json,
      reason: entry.reason?.trim().slice(0, 500) || null,
      outcome: entry.outcome ?? "succeeded",
      request_id: requestId,
    });
  } catch {
    // An audit write must never break the action it records.
  }
}

export type AuditRecord = {
  id: number;
  action: string;
  actorId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  actorType: string;
  targetType: string | null;
  targetId: string | null;
  metadata: Record<string, unknown>;
  reason: string | null;
  outcome: string;
  requestId: string | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
};

/** What the audit page narrows to (P2 spec 13). Dates are YYYY-MM-DD,
 * whole days in UTC. */
export type AuditFilters = {
  actorId?: string;
  /** An action, or a group of them ("report." for every report action). */
  action?: string;
  from?: string;
  to?: string;
  search?: string;
  /** Any of these action groups (not from the address). */
  groups?: string[];
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/i;

/** Filters from the page's address, dropping anything malformed. */
export function parseAuditFilters(
  params: Record<string, string | undefined>,
): AuditFilters {
  const action = params.action?.trim();
  const search = params.q?.trim().slice(0, 100);
  return {
    actorId: params.person && UUID.test(params.person) ? params.person : undefined,
    action: action && /^[a-z_]+\.?[a-z_]*$/.test(action) ? action : undefined,
    from: params.from && DAY.test(params.from) ? params.from : undefined,
    to: params.to && DAY.test(params.to) ? params.to : undefined,
    search: search || undefined,
  };
}

/** Newest first, `limit` at a time (50 on the page); pass the last id to
 * page back. */
export async function listAuditLog(
  supabase: Client,
  workspaceId: string,
  before?: number,
  filters: AuditFilters = {},
  limit = 50,
): Promise<AuditRecord[]> {
  let query = supabase
    .from("audit_logs")
    .select(
      "id, action, actor_id, actor_type, actor_email, target_type, target_id, metadata, reason, outcome, request_id, ip, user_agent, created_at, profiles(full_name, email)",
    )
    .eq("workspace_id", workspaceId)
    .order("id", { ascending: false })
    .limit(limit);
  if (before) query = query.lt("id", before);
  if (filters.actorId) query = query.eq("actor_id", filters.actorId);
  if (filters.action) {
    query = filters.action.endsWith(".")
      ? query.like("action", `${filters.action}%`)
      : query.eq("action", filters.action);
  }
  if (filters.groups?.length) {
    query = query.or(filters.groups.map((g) => `action.like.${g}%`).join(","));
  }
  if (filters.from) query = query.gte("created_at", `${filters.from}T00:00:00Z`);
  if (filters.to) query = query.lt("created_at", nextDay(filters.to));
  if (filters.search) {
    // PostgREST's or() is comma-separated: keep the term to plain text.
    const term = filters.search.replace(/[^\p{L}\p{N} @._-]/gu, " ").trim();
    if (term) {
      const like = `%${term}%`;
      query = query.or(
        ["action", "actor_email", "target_id", "reason"]
          .map((column) => `${column}.ilike.${like}`)
          .join(","),
      );
    }
  }
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map((row) => {
    const actor = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
    return {
      id: row.id,
      action: row.action,
      actorId: row.actor_id,
      actorName: actor?.full_name ?? null,
      actorEmail: row.actor_email ?? actor?.email ?? null,
      actorType: row.actor_type,
      targetType: row.target_type,
      targetId: row.target_id,
      metadata: (row.metadata ?? {}) as Record<string, unknown>,
      reason: row.reason,
      outcome: row.outcome,
      requestId: row.request_id,
      ip: typeof row.ip === "string" ? row.ip : null,
      userAgent: row.user_agent,
      createdAt: row.created_at,
    };
  });
}

function nextDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString();
}

/** Who did it, as the page and the export say it. */
export function auditActor(record: AuditRecord): string {
  if (record.actorType === "staff") return "Haikuform support";
  if (record.actorType === "api_key" || record.metadata.apiKeyId) return "API key";
  return record.actorName || record.actorEmail || "Haikuform";
}

/** Settings → Security: the workspace's controls and its last ten
 * sign-in and security events (P2 spec 13). Owners and admins. */
export async function workspaceSecurity(supabase: Client, workspaceId: string) {
  const [{ data }, events] = await Promise.all([
    supabase.rpc("workspace_security_summary", { p_workspace_id: workspaceId }),
    listAuditLog(
      supabase,
      workspaceId,
      undefined,
      { groups: ["auth.", "security.", "staff."] },
      10,
    ),
  ]);
  const summary = (data ?? {}) as {
    require_mfa?: boolean;
    session_days?: number;
    invite_domains?: string[];
    without_mfa?: number;
  };
  return {
    requireMfa: Boolean(summary.require_mfa),
    sessionDays: summary.session_days ?? 30,
    inviteDomains: summary.invite_domains ?? [],
    withoutMfa: summary.without_mfa ?? 0,
    events,
  };
}
