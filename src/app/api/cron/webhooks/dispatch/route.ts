import { NextResponse, type NextRequest } from "next/server";
import {
  dispatchDueDeliveries,
  enqueueAbandonedEvents,
  recoverMissingWebhookDeliveries,
} from "@/domains/webhooks";
import { createAdminClient } from "@/lib/supabase/admin";
import { dispatchDueMetaEvents } from "@/domains/meta/capi";
import { reportError } from "@/lib/observability/report";
import { rejectUnlessCron } from "@/lib/http/cron-auth";

// A batch of background work: bounded explicitly (seconds).
export const maxDuration = 60;

/**
 * Processes due webhook redeliveries (retries whose backoff window has
 * elapsed). There's no long-running worker in this deployment model,
 * so an external scheduler must call this periodically — e.g. Vercel
 * Cron (`vercel.json` crons entry) hitting this path every few
 * minutes, or a `pg_cron`/`curl` job pointed at it in any other host.
 * Most deliveries succeed on the immediate attempt made right when a
 * response completes (see /api/responses/[id]/complete); this sweep
 * only exists to pick up the ones that didn't.
 *
 * Protected by a shared secret (CRON_SECRET) rather than a user
 * session — nothing about triggering a retry sweep should be
 * reachable by an anonymous caller, since it fans out real HTTP
 * requests to creator-configured URLs.
 */
async function run(request: NextRequest) {
  const rejected = rejectUnlessCron(request);
  if (rejected) return rejected;
  const admin = createAdminClient();
  // Create anything a failed post-submit callback missed, then send.
  const { recovered } = await recoverMissingWebhookDeliveries(admin);
  // Unfinished responses gone quiet, for endpoints that asked (F-53).
  const { queued: abandoned } = await enqueueAbandonedEvents(admin);
  const result = await dispatchDueDeliveries(admin);
  // Meta Conversions API events (Formflow features, stage 3): queued,
  // retries, and the daily expired-token reminder.
  const meta = await dispatchDueMetaEvents(admin).catch((error) => {
    reportError(error, { operation: "cron.meta_capi" });
    return { processed: 0, sent: 0 };
  });
  return NextResponse.json({ ...result, recovered, abandoned, meta: meta.processed });
}

// GET for Vercel Cron (vercel.json), POST for other schedulers.
export const GET = run;
export const POST = run;
