import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { rejectUnlessCron } from "@/lib/http/cron-auth";
import { runAutomationCron } from "@/domains/automations/engine";
import { reportError } from "@/lib/observability/report";

export const maxDuration = 300;

/**
 * Automations (P3 spec 27), every minute from pg_cron
 * (`haikuform-automations`, migration 149): scheduled automations that
 * are due, over-limit runs that now fit, runs a lost callback missed,
 * partial responses that were left, due steps, waits and retries,
 * failure digests and the 90-day clean-up. Protected by CRON_SECRET.
 */
async function run(request: NextRequest) {
  const rejected = rejectUnlessCron(request);
  if (rejected) return rejected;
  try {
    return NextResponse.json(await runAutomationCron(createAdminClient()));
  } catch (error) {
    reportError(error, { operation: "cron.automations" });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

// GET for Vercel Cron, POST for pg_cron and other schedulers.
export const GET = run;
export const POST = run;
