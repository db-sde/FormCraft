import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { rejectUnlessCron } from "@/lib/http/cron-auth";
import "@/domains/connectors/registry";
import { dispatchConnectorJobs } from "@/domains/connectors/framework";
import { recoverMissingConnectorSyncs } from "@/domains/connectors/links";
import { syncCalendarBookings } from "@/domains/bookings/google-calendar";
import { sendBookingEmails, sendDueReminders } from "@/domains/bookings/emails";
import { refreshDueChoiceSources } from "@/domains/sources/refresh";
import { refreshDueSheetLists } from "@/domains/choice-lists/sheet";
import { runDocumentsNow } from "@/domains/doc-templates/jobs";
import { processEnrichments, remindAttention } from "@/domains/enrichment/engine";
import {
  emailBrokenConnections,
  purgeOldDeliveries,
  resumePlanPaused,
} from "@/domains/connectors/upkeep";

// A batch of background work: bounded explicitly (seconds).
export const maxDuration = 60;

/**
 * The connectors worker (spec §5.3): runs due connector jobs (calendar
 * events, app records), queues syncs a killed request missed, sends booking reminders, and
 * picks up bookings deleted or moved in Google Calendar. Also (P2 spec
 * 1): resumes links whose plan came back, emails admins about broken
 * connections once a day, and deletes deliveries over 90 days old. And
 * (P2 spec 11) refreshes choices that come from a sheet.
 * CRON_SECRET.
 */
async function run(request: NextRequest) {
  const rejected = rejectUnlessCron(request);
  if (rejected) return rejected;
  const admin = createAdminClient();
  const recovered = await recoverMissingConnectorSyncs(admin).catch(() => ({
    recovered: 0,
  }));
  // Before the run: links whose plan came back send what waited.
  const resumed = await resumePlanPaused(admin).catch(() => 0);
  const jobs = await dispatchConnectorJobs(admin);
  const brokenEmails = await emailBrokenConnections(admin).catch(() => 0);
  const purged = await purgeOldDeliveries(admin).catch(() => 0);
  // Choices from a sheet (P2 spec 11): the due snapshots.
  const choices = await refreshDueChoiceSources(admin).catch(() => 0);
  // Lists from a Google Sheet (P3 spec 57).
  const lists = await refreshDueSheetLists(admin).catch(() => 0);
  // Documents from templates (P3 spec 29) still due: retries and ones
  // waiting for the month's limit, made by the printer's own route.
  await runDocumentsNow(admin, {}, 15_000).catch(() => undefined);
  const reminders = await sendDueReminders(admin);
  const calendar = await syncCalendarBookings(admin, {
    onCancelled: async (id) => {
      await sendBookingEmails(admin, id, null, "cancelled").catch(() => null);
    },
  });
  // Lead enrichment (P3 spec 59): lookups a request didn't finish,
  // network retries, and the daily "needs attention" email. Last, and
  // one job at a time for up to 15 seconds, so a provider outage can't
  // hold up the rest of the run.
  const enrichment = await processEnrichments(admin, {
    limit: 25,
    budgetMs: 15_000,
  }).catch(() => ({ processed: 0 }));
  const enrichmentAlerts = await remindAttention(admin).catch(() => 0);
  return NextResponse.json({
    jobs: jobs.processed,
    recovered: recovered.recovered,
    resumed,
    brokenEmails,
    purged,
    choices,
    lists,
    enrichment: enrichment.processed,
    enrichmentAlerts,
    reminders,
    calendar,
  });
}

export const GET = run;
export const POST = run;
