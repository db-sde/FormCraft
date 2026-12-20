/**
 * System health in a few plain checks (admin handoff §5.1, §5.6), worked
 * out from what Operations already reads. Shared by Home and Operations.
 */
import type { Tone } from "./format";

type Queue = {
  pending: number;
  retrying: number;
  exhausted_24h: number;
  succeeded_24h: number;
  oldest_due: string | null;
};

export type OpsHealth = {
  queues: { webhooks: Queue; sheets: Queue; apps: Queue };
  scheduler: { calls_60m: number; ok_60m: number; last_ok_at: string | null };
};

export type OpsJobs = {
  jobs: {
    name: string;
    schedule: string;
    active: boolean;
    last_status: string | null;
    last_start: string | null;
    last_ms: number | null;
    failed_24h: number;
  }[];
  /** New-response emails to owners, last hour (P0-8 §7). */
  email_60m: { sent: number; failed: number; failing_forms?: number };
  /** The latest restore drill, worked or not (P0-7: the same row the
   * Backups section shows). */
  drills: {
    last_restore: string | null;
    last_restore_ok?: boolean | null;
    last_drill: string | null;
  };
};

export type Alert = {
  id: number;
  kind: string;
  severity: "critical" | "warning" | "info";
  message: string;
  details?: Record<string, unknown>;
  first_seen_at: string;
  last_seen_at: string;
  seen: number;
};

export type Check = {
  key: string;
  label: string;
  state: string;
  tone: Tone;
  detail: string;
  /** Needs a look: shown on Home's "Needs your attention". */
  degraded: boolean;
};

const DAY = 86_400_000;

export function healthChecks(
  health: OpsHealth | null,
  jobs: OpsJobs | null,
  alerts: Alert[],
  now = Date.now(),
): Check[] {
  const checks: Check[] = [];
  checks.push({
    key: "database",
    label: "Database",
    state: health ? "Healthy" : "Not answering",
    tone: health ? "good" : "bad",
    detail: health ? "Answering normally" : "Couldn't read the health checks",
    degraded: !health,
  });

  const email = jobs?.email_60m ?? { sent: 0, failed: 0 };
  const sent = email.sent + email.failed;
  const rate = sent ? (email.sent / sent) * 100 : 100;
  const failingForms = email.failing_forms ?? 0;
  const formsLine = failingForms
    ? `, ${failingForms} form${failingForms === 1 ? "" : "s"} failing now`
    : "";
  checks.push({
    key: "email",
    label: "Email delivery",
    state:
      sent === 0
        ? "Quiet"
        : rate >= 99
          ? "Healthy"
          : rate >= 95
            ? `${rate.toFixed(1)}%, slower`
            : `${rate.toFixed(1)}%, failing`,
    tone: sent === 0 || rate >= 99 ? "good" : rate >= 95 ? "warn" : "bad",
    detail:
      sent === 0
        ? `No new-response emails in the last hour${formsLine}`
        : `${rate.toFixed(1)}% delivered, last hour${formsLine}`,
    degraded: (sent > 0 && rate < 99) || failingForms > 0,
  });

  const list = jobs?.jobs ?? [];
  const ran = list.filter((j) => j.last_status === "succeeded").length;
  const failing = list.filter((j) => j.last_status === "failed" || j.failed_24h > 0);
  checks.push({
    key: "jobs",
    label: "Scheduled jobs",
    state:
      list.length === 0
        ? "Not set up"
        : failing.length
          ? `${failing.length} failing`
          : `${ran} of ${list.length} ran`,
    tone: list.length === 0 ? "neutral" : failing.length ? "bad" : "good",
    detail:
      list.length === 0
        ? "The database scheduler isn't running here"
        : failing.length
          ? `Failed in the last day: ${failing.length}`
          : "Every job's last run worked",
    degraded: failing.length > 0,
  });

  const q = health?.queues;
  const stuck = q
    ? q.webhooks.exhausted_24h + q.sheets.exhausted_24h + q.apps.exhausted_24h
    : 0;
  const retrying = q ? q.webhooks.retrying + q.sheets.retrying + q.apps.retrying : 0;
  checks.push({
    key: "deliveries",
    label: "Integrations",
    state: stuck ? `${stuck} gave up` : retrying ? `${retrying} retrying` : "Healthy",
    tone: stuck ? "bad" : retrying ? "warn" : "good",
    detail: stuck
      ? "Webhook, Sheets or app deliveries stopped retrying in the last day"
      : retrying
        ? "Some deliveries are being retried"
        : "Webhooks, Sheets and apps are delivering",
    degraded: stuck > 0,
  });

  const last = jobs?.drills.last_restore
    ? new Date(jobs.drills.last_restore).getTime()
    : null;
  const overdue = last === null || now - last > 90 * DAY;
  const failed = last !== null && jobs?.drills.last_restore_ok === false;
  const ago = last === null ? 0 : Math.round((now - last) / DAY);
  checks.push({
    key: "backups",
    label: "Restore drills",
    state:
      last === null
        ? "None yet"
        : failed
          ? "Last one failed"
          : overdue
            ? "Overdue"
            : "Done",
    tone: failed ? "bad" : overdue ? "warn" : "good",
    detail:
      last === null
        ? "No restore drill recorded"
        : failed
          ? `The last one, ${ago === 0 ? "today" : `${ago} days ago`}, didn't work: run it again`
          : `Last one ${ago === 0 ? "today" : `${ago} days ago`} (due every 90)`,
    degraded: failed,
  });

  const ai = alerts.find((a) => /^ai/.test(a.kind));
  checks.push({
    key: "ai",
    label: "AI providers",
    state: ai ? (ai.severity === "critical" ? "Failing" : "Slower") : "Healthy",
    tone: ai ? (ai.severity === "critical" ? "bad" : "warn") : "good",
    detail: ai ? ai.message : "No AI alerts open",
    degraded: Boolean(ai),
  });
  return checks;
}

/** Alerts a person should confirm ("It was me"), not a condition. */
export function isOneOff(kind: string): boolean {
  return /^(staff_new_ip|emergency_approval|change_executed):/.test(kind);
}

const DAY_MS = 86_400_000;

/** When the next restore drill is due: 90 days after the last, or 7
 * after a failed one (bug list HF-95), and whether that has passed. */
export function restoreDrillDue(
  last: { tested_at: string; succeeded: boolean } | undefined,
  now: number = Date.now(),
): { due: string | null; overdue: boolean } {
  if (!last) return { due: null, overdue: false };
  const due = new Date(last.tested_at).getTime() + (last.succeeded ? 90 : 7) * DAY_MS;
  return { due: new Date(due).toISOString(), overdue: due < now };
}

/** The alert an overdue drill raises (retest HF-95): it goes once a
 * drill is recorded. Not stored, so it has no id of its own. */
export function overdueDrillAlert(due: string, now: number = Date.now()): Alert {
  return {
    id: -1,
    kind: "restore_drill_overdue",
    severity: "warning",
    message: "The restore drill is overdue. Run one and record it under Backups.",
    first_seen_at: due,
    last_seen_at: new Date(now).toISOString(),
    seen: 1,
  };
}
