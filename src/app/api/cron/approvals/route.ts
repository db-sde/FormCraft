import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { rejectUnlessCron } from "@/lib/http/cron-auth";
import { runApprovalJobs } from "@/domains/approvals/engine";
import { reportError } from "@/lib/observability/report";

export const maxDuration = 60;

/**
 * Approvals (P3 spec 26), every 15 minutes from pg_cron
 * (`haikuform-approvals`, migration 147): reminders that are due, steps
 * past their timeout, and steps whose approvers all left. Protected by
 * CRON_SECRET.
 */
async function run(request: NextRequest) {
  const rejected = rejectUnlessCron(request);
  if (rejected) return rejected;
  try {
    return NextResponse.json(await runApprovalJobs(createAdminClient()));
  } catch (error) {
    reportError(error, { operation: "cron.approvals" });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

// GET for Vercel Cron, POST for pg_cron and other schedulers.
export const GET = run;
export const POST = run;
