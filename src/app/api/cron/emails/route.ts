import { NextResponse, type NextRequest } from "next/server";
import {
  dispatchOwnerEmails,
  recoverMissedOwnerEmails,
} from "@/domains/notifications/owner-queue";
import { sendOpeningEmails } from "@/domains/notifications/opening";
import { sendMentionEmails } from "@/domains/coedit/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { rejectUnlessCron } from "@/lib/http/cron-auth";

// A batch of background work: bounded explicitly (seconds).
export const maxDuration = 60;

/**
 * New-response emails to form owners (P0-8), once a minute from
 * pg_cron (`formcraft-emails`, migration 103): queues any a completion
 * missed, then sends what's due, including retries after about 1, 5
 * and 30 minutes. Also sends "your form is now open" emails (P1 spec 5).
 * Protected by CRON_SECRET.
 */
async function run(request: NextRequest) {
  const rejected = rejectUnlessCron(request);
  if (rejected) return rejected;
  const admin = createAdminClient();
  const recovered = await recoverMissedOwnerEmails(admin);
  const result = await dispatchOwnerEmails(admin);
  // "Your form is now open" (P1 spec 5): due within the minute.
  const opened = await sendOpeningEmails(admin);
  // @mentions in builder comments (P3 spec 50) that waited out the
  // 10-minute gap.
  const mentions = await sendMentionEmails(admin).catch(() => 0);
  return NextResponse.json({ ...result, recovered, opened, mentions });
}

// GET for Vercel Cron, POST for pg_cron and other schedulers.
export const GET = run;
export const POST = run;
