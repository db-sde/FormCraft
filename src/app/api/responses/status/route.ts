import { z } from "zod";
import { NextResponse, type NextRequest } from "next/server";
import { checkAvailability } from "@/domains/forms/availability";
import { hitRateLimit } from "@/domains/abuse";
import { createAdminClient } from "@/lib/supabase/admin";
import { apiError, getClientIp } from "../shared";

const Query = z.object({ formId: z.string().uuid() });

/**
 * Whether a published form is open now, on the server's clock (P1 spec
 * 5). The "not open yet" page asks at its countdown's end (with a
 * random 0–3 s delay, so a crowd doesn't arrive in one second) and
 * loads the form once this says "open". Under /api/responses/ so it
 * works on custom domains too. Says nothing about the form's content.
 */
export async function GET(request: NextRequest) {
  const parsed = Query.safeParse({
    formId: request.nextUrl.searchParams.get("formId"),
  });
  if (!parsed.success) return apiError("invalid_query", "Invalid request.", 400);
  const { formId } = parsed.data;
  const admin = createAdminClient();
  const ip = getClientIp(request);
  if (!(await hitRateLimit(admin, `form-status:${ip}:${formId}`, 30, 60_000)).allowed) {
    return apiError("rate_limited", "Too many requests.", 429);
  }
  const { data: live } = await admin
    .from("form_versions")
    .select("id")
    .eq("form_id", formId)
    .eq("status", "published")
    .maybeSingle();
  if (!live) return apiError("not_found", "Form not found.", 404);

  const availability = await checkAvailability(admin, formId);
  const status = availability.open
    ? "open"
    : availability.reason === "scheduled"
      ? "scheduled"
      : "closed";
  return NextResponse.json(
    {
      status,
      ...(availability.open === false && availability.reason === "scheduled"
        ? { opensAt: availability.opensAt }
        : {}),
      serverNow: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
