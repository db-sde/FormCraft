import { NextResponse, type NextRequest } from "next/server";
import { recheckDomains } from "@/domains/domains";
import { recheckAppHosts } from "@/domains/white-label/app-host";
import { createAdminClient } from "@/lib/supabase/admin";
import { rejectUnlessCron } from "@/lib/http/cron-auth";

// A batch of background work: bounded explicitly (seconds).
export const maxDuration = 60;

/**
 * Re-checks every custom domain's DNS (P2.2): a domain whose TXT record
 * was removed goes to "error" and stops being served; pending ones are
 * verified once their record appears. Protected by CRON_SECRET.
 */
async function run(request: NextRequest) {
  const rejected = rejectUnlessCron(request);
  if (rejected) return rejected;
  const admin = createAdminClient();
  const domains = await recheckDomains(admin);
  // Agencies' client sign-in addresses (white-label phase C), the same way.
  const appHosts = await recheckAppHosts(admin).catch(() => null);
  return NextResponse.json({ ...domains, appHosts });
}

export const GET = run;
export const POST = run;
