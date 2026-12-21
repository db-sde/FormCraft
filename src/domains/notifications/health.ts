import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

/** Most unsent notifications listed (and sent again at once). */
export const MAX_SKIPPED = 25;

export type SkippedNotification = {
  responseId: string;
  at: string;
  outcome: "skipped" | "failed";
  reason: string | null;
};

/**
 * Whether the form owner's new-response emails are going out
 * (OWNER-EMAILS.md §4–5), from the email log (migration 103):
 *
 * - "off": the creator turned them off for this form.
 * - "not_set_up": this server has no way to send email (loud, §2).
 * - "failing": the latest attempt failed (`consecutive_failures > 0`);
 *   cleared by the next email that goes.
 * - "sending": the latest attempt went, or none was needed yet.
 *
 * `skipped` lists the responses whose email didn't go, newest first,
 * so they can be sent again.
 */
export type EmailHealth = {
  state: "sending" | "not_set_up" | "failing" | "off";
  lastTriedAt: string | null;
  lastSentAt: string | null;
  lastError: string | null;
  skipped: SkippedNotification[];
};

const UNSENT = ["failed", "retrying", "deferred", "suppressed", "bounced"] as const;

export async function getOwnerEmailHealth(
  supabase: Client,
  formId: string,
  options: { configured: boolean; enabled: boolean },
): Promise<EmailHealth> {
  const [{ data: status }, { data: rows }] = await Promise.all([
    supabase
      .from("form_email_status")
      .select("last_attempt_at, last_success_at, last_error, consecutive_failures")
      .eq("form_id", formId)
      .maybeSingle(),
    supabase
      .from("owner_email_log")
      .select("response_id, status, last_error, created_at, responses(is_test)")
      .eq("form_id", formId)
      .eq("kind", "response")
      .in("status", [...UNSENT])
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  const skipped: SkippedNotification[] = [];
  for (const r of rows ?? []) {
    if (!r.response_id || skipped.some((s) => s.responseId === r.response_id)) continue;
    // A test response's email isn't the form's (round-two retest).
    if (r.responses?.is_test) continue;
    skipped.push({
      responseId: r.response_id,
      at: r.created_at,
      outcome: r.status === "deferred" ? "skipped" : "failed",
      reason: r.last_error,
    });
    if (skipped.length >= MAX_SKIPPED) break;
  }
  const failing = (status?.consecutive_failures ?? 0) > 0;
  const state: EmailHealth["state"] = !options.enabled
    ? "off"
    : !options.configured
      ? "not_set_up"
      : failing
        ? "failing"
        : "sending";
  return {
    state,
    lastTriedAt: status?.last_attempt_at ?? null,
    lastSentAt: status?.last_success_at ?? null,
    lastError: failing ? (status?.last_error ?? null) : null,
    skipped,
  };
}

/**
 * The forms showing "Emails not sending" on the dashboard (§4): only
 * while the latest attempt failed and the form's emails are on.
 */
export async function formsWithEmailWarning(
  supabase: Client,
  formIds: string[],
): Promise<Set<string>> {
  if (formIds.length === 0) return new Set();
  const [{ data: failing }, { data: off }] = await Promise.all([
    supabase
      .from("form_email_status")
      .select("form_id")
      .in("form_id", formIds)
      .gt("consecutive_failures", 0),
    supabase
      .from("notification_settings")
      .select("form_id")
      .in("form_id", formIds)
      .eq("enabled", false),
  ]);
  const disabled = new Set((off ?? []).map((r) => r.form_id));
  return new Set((failing ?? []).map((r) => r.form_id).filter((id) => !disabled.has(id)));
}
