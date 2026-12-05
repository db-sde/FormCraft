import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

/** Most skipped notifications listed (and resent at once). */
export const MAX_SKIPPED = 25;

export type SkippedNotification = {
  responseId: string;
  at: string;
  outcome: "skipped" | "failed";
  reason: string | null;
};

/**
 * Whether the form owner's new-response emails are going out (other
 * screens §3), worked out on the server from what actually happened:
 *
 * - "off": the creator turned them off for this form.
 * - "not_set_up": this server has no way to send email.
 * - "failing": the last attempt was skipped or refused.
 * - "sending": the last attempt went (or none was needed yet).
 *
 * `skipped` lists the responses since the last email that went, newest
 * first, so they can be resent once email works.
 */
export type EmailHealth = {
  state: "sending" | "not_set_up" | "failing" | "off";
  lastTriedAt: string | null;
  skipped: SkippedNotification[];
};

export async function getOwnerEmailHealth(
  supabase: Client,
  formId: string,
  options: { configured: boolean; enabled: boolean },
): Promise<EmailHealth> {
  const { data } = await supabase
    .from("response_events")
    .select("response_id, outcome, detail, created_at, responses!inner(form_id)")
    .eq("kind", "email_owner")
    .eq("responses.form_id", formId)
    .order("created_at", { ascending: false })
    .limit(100);
  const events = data ?? [];
  const skipped: SkippedNotification[] = [];
  for (const e of events) {
    if (e.outcome === "ok") break;
    if (e.outcome !== "skipped" && e.outcome !== "failed") continue;
    if (skipped.some((s) => s.responseId === e.response_id)) continue;
    const detail = (e.detail ?? {}) as { reason?: unknown };
    skipped.push({
      responseId: e.response_id,
      at: e.created_at,
      outcome: e.outcome,
      reason: typeof detail.reason === "string" ? detail.reason : null,
    });
    if (skipped.length >= MAX_SKIPPED) break;
  }
  const last = events[0];
  const state: EmailHealth["state"] = !options.enabled
    ? "off"
    : !options.configured
      ? "not_set_up"
      : last && last.outcome !== "ok"
        ? "failing"
        : "sending";
  return { state, lastTriedAt: last?.created_at ?? null, skipped };
}

/**
 * The forms whose last new-response email was skipped or refused while
 * notifications are on, for the coral dot on the dashboard's form cards
 * (other screens §3). Looks at the most recent attempts only.
 */
export async function formsWithEmailWarning(
  supabase: Client,
  formIds: string[],
): Promise<Set<string>> {
  if (formIds.length === 0) return new Set();
  const [{ data: events }, { data: off }] = await Promise.all([
    supabase
      .from("response_events")
      .select("outcome, created_at, responses!inner(form_id)")
      .eq("kind", "email_owner")
      .in("responses.form_id", formIds)
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase
      .from("notification_settings")
      .select("form_id")
      .in("form_id", formIds)
      .eq("enabled", false),
  ]);
  const disabled = new Set((off ?? []).map((r) => r.form_id));
  const seen = new Set<string>();
  const warn = new Set<string>();
  for (const e of events ?? []) {
    const formId = e.responses.form_id;
    if (seen.has(formId)) continue;
    seen.add(formId);
    if (e.outcome !== "ok" && !disabled.has(formId)) warn.add(formId);
  }
  return warn;
}
