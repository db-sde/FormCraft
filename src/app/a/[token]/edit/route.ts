import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { statusPageEditLink } from "@/domains/approvals/pages";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { EDIT_PATH } from "@/domains/responses/edits";
import { resolveClientIp } from "@/lib/http/ip";

/**
 * "Edit your response" on the approval status page (bug list HF-113):
 * while changes are requested, a fresh edit link, then the edit page.
 * Otherwise back to the status page, which says where things stand.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const admin = createAdminClient();
  const ip = resolveClientIp((name) => request.headers.get(name));
  const limit = await hitRateLimit(admin, `approval-edit:${ip}`, 20, 3600_000);
  const back = NextResponse.redirect(
    new URL(`/a/${encodeURIComponent(token)}`, request.url),
    303,
  );
  if (!limit.allowed) return back;
  const link = await statusPageEditLink(admin, token);
  if (!link) return back;
  const res = NextResponse.redirect(
    new URL(`${EDIT_PATH}${link.token}`, request.url),
    303,
  );
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
}
