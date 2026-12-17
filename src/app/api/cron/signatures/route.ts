import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { rejectUnlessCron } from "@/lib/http/cron-auth";
import { runSignatureJobs } from "@/domains/signatures/engine";
import { reportError } from "@/lib/observability/report";

export const maxDuration = 300;

/**
 * E-signatures (P3 spec 28), every 5 minutes from pg_cron
 * (`haikuform-signatures`, migration 148): documents to prepare, requests
 * to seal, reminders that are due and links that expired. Protected by
 * CRON_SECRET.
 */
async function run(request: NextRequest) {
  const rejected = rejectUnlessCron(request);
  if (rejected) return rejected;
  try {
    return NextResponse.json(await runSignatureJobs(createAdminClient()));
  } catch (error) {
    reportError(error, { operation: "cron.signatures" });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

// GET for Vercel Cron, POST for pg_cron and other schedulers.
export const GET = run;
export const POST = run;
