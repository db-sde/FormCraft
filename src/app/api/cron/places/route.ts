import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { rejectUnlessCron } from "@/lib/http/cron-auth";
import { reportError } from "@/lib/observability/report";
import { downloadPlaces, loadPlaces } from "@/domains/choice-lists/geonames";

// Downloads about 11 MB and writes about 170,000 rows.
export const maxDuration = 300;

/**
 * Dependent dropdowns (P3 spec 57): reloads the place data from GeoNames
 * every 3 months (pg_cron `haikuform-places-reload`, migration 144). A
 * failed download or a file that looks incomplete keeps the data as it
 * is. Protected by CRON_SECRET.
 */
async function run(request: NextRequest) {
  const rejected = rejectUnlessCron(request);
  if (rejected) return rejected;
  try {
    const counts = await loadPlaces(createAdminClient(), await downloadPlaces());
    return NextResponse.json({ ok: true, ...counts });
  } catch (error) {
    reportError(error, { operation: "cron.places" });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

// GET for Vercel Cron, POST for pg_cron and other schedulers.
export const GET = run;
export const POST = run;
