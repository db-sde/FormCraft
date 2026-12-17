import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { rejectUnlessCron } from "@/lib/http/cron-auth";
import { runSurveySends } from "@/domains/surveys/worker";
import { runSchedules } from "@/domains/surveys/schedules";
import { syncDailySheets } from "@/domains/surveys/contacts";
import { runRecovery } from "@/domains/recovery/server";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { reportError } from "@/lib/observability/report";

/**
 * Survey sends (P3 spec 40), every minute from pg_cron
 * (`haikuform-surveys`, migration 152): starts scheduled sends, sends
 * invites and reminders inside each send's window and daily cap, pauses
 * sends that bounce too much, re-reads Sheet lists once a day, and tidies
 * up once an hour. Recurring surveys (P3 spec 42) start their waves here
 * first, so a new wave sends in the same run. Recovery emails (P3 spec
 * 62) go out here too. Protected by CRON_SECRET.
 */
export const maxDuration = 60;

async function run(request: NextRequest) {
  const rejected = rejectUnlessCron(request);
  if (rejected) return rejected;
  try {
    const admin = createAdminClient();
    const now = new Date();
    const schedules = await runSchedules(admin);
    const sends = await runSurveySends(admin);
    const recovery = await runRecovery(admin).catch((error) => {
      reportError(error, { operation: "cron.recovery" });
      return null;
    });
    const sheets =
      now.getUTCMinutes() % 15 === 3
        ? await syncDailySheets(admin, async (ws) => {
            const plan = await getWorkspacePlan(admin, ws);
            return plan.entitlements.contacts_per_list ?? null;
          })
        : 0;
    const pruned =
      now.getUTCMinutes() === 11 ? (await admin.rpc("survey_prune")).data : null;
    return NextResponse.json({ ...sends, schedules, recovery, sheets, pruned });
  } catch (error) {
    reportError(error, { operation: "cron.surveys" });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

// GET for Vercel Cron, POST for pg_cron and other schedulers.
export const GET = run;
export const POST = run;
