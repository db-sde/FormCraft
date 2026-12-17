import { z } from "zod";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { hitRateLimit } from "@/domains/abuse";
import { headerCountry } from "@/domains/geo/countries";
import { COUNTRY_HEADER } from "@/domains/geo/server";
import { recordConsent, withdrawConsent } from "@/domains/recovery/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { apiError, getClientIp, readJsonBody, writeDenied } from "../../shared";

/**
 * Recovery emails (P3 spec 62): the respondent agreed to be emailed a
 * link if they don't finish (POST), or unticked the box (DELETE). What
 * they were shown is worked out again on the server from the form's
 * settings and their country; only the browser that started the
 * response may do either.
 */

const Body = z.object({
  email: z.string().trim().min(3).max(254),
  kind: z.enum(["notice", "tickbox"]),
});

async function guard(request: NextRequest, id: string) {
  if (!z.string().uuid().safeParse(id).success)
    return apiError("invalid_body", "Invalid response id.", 400);
  const admin = createAdminClient();
  const [session, ip] = await Promise.all([
    hitRateLimit(admin, `recovery:${id}`, 30, 60_000),
    hitRateLimit(admin, `recovery-ip:${getClientIp(request)}`, 120, 60_000),
  ]);
  if (!session.allowed || !ip.allowed)
    return apiError("rate_limited", "Too many attempts. Please try again shortly.", 429);
  return writeDenied(request, admin, id);
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const denied = await guard(request, id);
  if (denied) return denied;
  const body = Body.safeParse(await readJsonBody(request, 2_000));
  if (!body.success) return apiError("invalid_body", "Invalid request.", 400);
  const country = headerCountry(request.headers.get(COUNTRY_HEADER));
  const outcome = await recordConsent(createAdminClient(), id, body.data, country);
  if (outcome === "invalid") return apiError("invalid_body", "Invalid request.", 400);
  return NextResponse.json({ ok: outcome === "ok" });
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const denied = await guard(request, id);
  if (denied) return denied;
  await withdrawConsent(createAdminClient(), id);
  return NextResponse.json({ ok: true });
}
