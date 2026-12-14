import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { rejectUnlessCron } from "@/lib/http/cron-auth";
import { getBackupStatus } from "@/domains/observability/backups";
import { defaultSender } from "@/domains/notifications/mailer";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { removeQueuedFiles, sendQueuedNotices } from "@/domains/ops/background";
import { sendAgencyEndingEmails } from "@/domains/agencies/ending";
import { checkDueEmailDomains, resendDomains } from "@/domains/white-label/email-domains";
import { refreshDisposableList } from "@/domains/leads/disposable-list";

export const maxDuration = 60;

/**
 * Operations alerts (Super Admin Phase 2): runs the database's checks,
 * adds the backup check, keeps a daily copy of the audit trail's latest
 * fingerprint outside the database, and emails new alerts to owners and
 * admins. Every 5 minutes from the database scheduler and daily from
 * Vercel Cron, so a broken scheduler still gets reported. Protected by
 * CRON_SECRET; GET for Vercel Cron, POST for the database scheduler.
 */
async function run(request: NextRequest) {
  const rejected = rejectUnlessCron(request);
  if (rejected) return rejected;
  const admin = createAdminClient();
  await admin.rpc("ops_run_checks");
  // Phase 4: privacy deadlines, retention runs, stuck queues.
  await admin.rpc("ops_phase4_checks");
  // Phase 5: high-risk changes carried out, the access review, restore drills.
  await admin.rpc("ops_phase5_checks");
  // Stale change requests expire, each logged in the audit trail (QA AR1-07).
  await admin.rpc("ops_expire_change_requests");
  // Trials that are due go back to the plan before; paying ones just end.
  await admin.rpc("ops_end_trials");

  // Background work; a failure here is logged and doesn't stop the alerts.
  const send = defaultSender();
  const work: Record<string, unknown> = {};
  try {
    work.files = await removeQueuedFiles(admin);
  } catch (error) {
    console.error(
      JSON.stringify({ event: "ops_file_removal_failed", error: String(error) }),
    );
  }
  try {
    work.notices = await sendQueuedNotices(admin, send);
  } catch (error) {
    console.error(JSON.stringify({ event: "ops_notices_failed", error: String(error) }));
  }
  // Client workspaces (P1 spec 1): handover links that ran out, address
  // quotas grandfathered until renewal, and the 14-day "Agency is
  // ending" email to agency owners.
  try {
    work.handovers_expired = (await admin.rpc("ops_expire_handovers")).data ?? 0;
    work.address_quotas_ended =
      (await admin.rpc("ops_end_address_grandfathering")).data ?? 0;
    work.agency_ending_emails = await sendAgencyEndingEmails(admin, send);
  } catch (error) {
    console.error(JSON.stringify({ event: "ops_agency_failed", error: String(error) }));
  }
  // White-label email domains (P1 spec 3, phase B): each is checked with
  // the provider every 10 minutes for 72 hours, then every 6 hours.
  try {
    work.email_domains = await checkDueEmailDomains(admin, resendDomains());
  } catch (error) {
    console.error(
      JSON.stringify({ event: "ops_email_domains_failed", error: String(error) }),
    );
  }

  // Throwaway email domains (P2 spec 5): the open list, once a week; a
  // failed download is tried again six hours later at the earliest.
  try {
    if (
      (await hitRateLimit(admin, "ops:disposable-list", 1, 6 * 60 * 60 * 1000)).allowed
    ) {
      work.disposable_list = await refreshDisposableList(admin);
    }
  } catch (error) {
    console.error(
      JSON.stringify({ event: "ops_disposable_list_failed", error: String(error) }),
    );
  }

  // New-response emails (P0-8 §7): the provider's key, and the delivery
  // rate over the last hour from the email log (once there's enough to
  // judge: 10 or more).
  await admin.rpc("ops_set_alert", {
    p_kind: "email_not_configured",
    p_severity: "critical",
    p_message:
      "The email provider's key is missing on the server, so no new-response emails can go to form owners.",
    p_details: {},
    p_active: !process.env.RESEND_API_KEY,
  });
  const { data: delivery } = await admin.rpc("ops_email_delivery");
  const d = (delivery ?? {}) as {
    sent?: number;
    failed?: number;
    failing_forms?: number;
  };
  const tried = (d.sent ?? 0) + (d.failed ?? 0);
  const rate = tried ? ((d.sent ?? 0) / tried) * 100 : 100;
  await admin.rpc("ops_set_alert", {
    p_kind: "email_delivery_low",
    p_severity: "warning",
    p_message: `Only ${rate.toFixed(1)}% of new-response emails went out in the last hour (${d.failed ?? 0} of ${tried} failed; ${d.failing_forms ?? 0} forms failing now).`,
    p_details: {
      sent: d.sent ?? 0,
      failed: d.failed ?? 0,
      failing_forms: d.failing_forms ?? 0,
    },
    p_active: tried >= 10 && rate < 95,
  });

  // Backups: only with a token that can read them.
  const backups = await getBackupStatus();
  if (backups.configured) {
    const active = !backups.ok || backups.stale;
    await admin.rpc("ops_set_alert", {
      p_kind: "backup_stale",
      p_severity: "critical",
      p_message: !backups.ok
        ? `Backup status unavailable: ${backups.error}.`
        : backups.latestBackupAt
          ? `The latest database backup is from ${backups.latestBackupAt}, over 26 hours ago, and point-in-time recovery is off.`
          : "The database has no backups and point-in-time recovery is off.",
      p_details: backups.ok
        ? { latest: backups.latestBackupAt, pitr: backups.pitrEnabled }
        : {},
      p_active: active,
    });
  }

  // Once a day: the audit trail's latest fingerprint, kept outside the
  // database (in the logs, and in the owners' email when it's set up).
  const day = new Date().toISOString().slice(0, 10);
  const anchor = await hitRateLimit(
    admin,
    `ops-audit-anchor:${day}`,
    1,
    26 * 60 * 60 * 1000,
  );
  let anchorLine: string | null = null;
  if (anchor.allowed) {
    const { data } = await admin.rpc("admin_verify_audit_chain");
    const head = data?.[0];
    if (head) {
      anchorLine = `Audit trail on ${day}: ${head.entries} entries, latest fingerprint ${head.head_hash ?? "none"}${head.first_broken_id ? `, BROKEN at entry ${head.first_broken_id}` : ""}.`;
      console.info(JSON.stringify({ event: "audit_anchor", day, ...head }));
    }
  }

  const { data: alerts } = await admin.rpc("ops_alerts_to_notify");
  const pending = alerts ?? [];
  if (pending.length === 0 && !anchorLine)
    return NextResponse.json({ alerts: 0, ...work });

  const { data: people } = await admin.rpc("ops_alert_recipients");
  const to = (people ?? []).map((p) => p.email).filter(Boolean);
  const lines = pending.map((a) => `[${a.severity}] ${a.message}`);
  if (anchorLine) lines.push(anchorLine);
  let sent = false;
  if (send && to.length > 0) {
    const result = await send({
      to,
      subject:
        pending.length > 0
          ? `Haikuform operations: ${pending.length} alert${pending.length === 1 ? "" : "s"}`
          : "Haikuform operations: daily audit fingerprint",
      text: `${lines.join("\n")}\n\nDetails in the staff portal, Operations.`,
      html: renderEmailHtml({
        tag: "Operations",
        tagColor: "#b42318",
        title: pending.length > 0 ? "Something needs a look" : "Daily audit fingerprint",
        body: lines.join("\n"),
        fine: "Sent to Haikuform owners and admins. Details are in the staff portal under Operations.",
      }),
    });
    sent = result.ok;
  }
  if (!sent) {
    // No email set up (or it failed): the logs and the portal still have it.
    // Logged at the most severe alert's level, so notices don't fill the
    // error logs (QA FC15-09).
    const urgent = pending.some((a) => a.severity !== "info");
    (urgent ? console.error : console.info)(
      JSON.stringify({ event: "ops_alerts", alerts: lines }),
    );
  }
  if (pending.length > 0) {
    await admin.rpc("ops_mark_notified", { p_ids: pending.map((a) => a.id) });
  }
  return NextResponse.json({ alerts: pending.length, emailed: sent, ...work });
}

export const GET = run;
export const POST = run;
