import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { rejectUnlessCron } from "@/lib/http/cron-auth";
import { runSmtpQueue } from "@/domains/smtp/queue";
import { recheckDns } from "@/domains/smtp/manage";
import { reportError } from "@/lib/observability/report";

/**
 * Custom SMTP (P3 spec 39), every minute from pg_cron (`haikuform-smtp`,
 * migration 151): sends queued emails through workspaces' own servers,
 * retries, falls back and alerts; re-checks DNS once a day and tidies up
 * once an hour. Protected by CRON_SECRET.
 */
export const maxDuration = 60;

async function run(request: NextRequest) {
  const rejected = rejectUnlessCron(request);
  if (rejected) return rejected;
  try {
    const admin = createAdminClient();
    const now = new Date();
    const queue = await runSmtpQueue(admin);
    const dns = await recheckDns(admin, now);
    const pruned =
      now.getUTCMinutes() === 7 ? (await admin.rpc("smtp_prune")).data : null;
    return NextResponse.json({ ...queue, dns, pruned });
  } catch (error) {
    reportError(error, { operation: "cron.smtp" });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

// GET for Vercel Cron, POST for pg_cron and other schedulers.
export const GET = run;
export const POST = run;
