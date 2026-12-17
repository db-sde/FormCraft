import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { rejectUnlessCron } from "@/lib/http/cron-auth";
import { runPortalCron } from "@/domains/portal/manage";
import { reportError } from "@/lib/observability/report";

/**
 * Respondent portals (P3 spec 31), daily from pg_cron (`haikuform-portal`,
 * migration 150): prunes codes and old sessions, and warns owners whose
 * plan dropped below Business (the portal closes 14 days later).
 * Protected by CRON_SECRET.
 */
async function run(request: NextRequest) {
  const rejected = rejectUnlessCron(request);
  if (rejected) return rejected;
  try {
    return NextResponse.json(await runPortalCron(createAdminClient()));
  } catch (error) {
    reportError(error, { operation: "cron.portal" });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

// GET for Vercel Cron, POST for pg_cron and other schedulers.
export const GET = run;
export const POST = run;
