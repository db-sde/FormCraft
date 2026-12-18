import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { rejectUnlessCron } from "@/lib/http/cron-auth";
import { runImports } from "@/domains/importers/jobs";
import { STEP_BUDGET_MS } from "@/domains/importers/rules";

// One import step runs up to 250 seconds (P3 spec 60).
export const maxDuration = 300;

/**
 * Importers (P3 spec 60), once a minute from pg_cron (`haikuform-imports`,
 * migration 159): due import steps (each saves where it stopped), then
 * due "keep bringing in new responses" passes, and tokens past their 6
 * hours or 30 days wiped. Protected by CRON_SECRET.
 */
async function run(request: NextRequest) {
  const rejected = rejectUnlessCron(request);
  if (rejected) return rejected;
  const result = await runImports(createAdminClient(), { budgetMs: STEP_BUDGET_MS });
  return NextResponse.json(result);
}

// GET for Vercel Cron, POST for pg_cron and other schedulers.
export const GET = run;
export const POST = run;
