import { z } from "zod";
import { NextResponse, type NextRequest } from "next/server";
import { hitRateLimit } from "@/domains/abuse";
import { limitCounts } from "@/domains/limits/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { apiError, getClientIp } from "../shared";

const Query = z.object({ formId: z.string().uuid() });

/**
 * Places left on each limited option of a published form (P2 spec 12):
 * the form reads them when it loads and again when the respondent reaches
 * a limited question. Counts only, never who took a place. Cached for 5
 * seconds; the submit is what decides. Under /api/responses/ so it works
 * on custom domains too (the spec's /api/f/{formId}/limits).
 */
export async function GET(request: NextRequest) {
  const parsed = Query.safeParse({
    formId: request.nextUrl.searchParams.get("formId"),
  });
  if (!parsed.success) return apiError("invalid_query", "Invalid request.", 400);
  const { formId } = parsed.data;
  const admin = createAdminClient();
  const ip = getClientIp(request);
  if (!(await hitRateLimit(admin, `form-limits:${ip}:${formId}`, 60, 60_000)).allowed) {
    return apiError("rate_limited", "Too many requests.", 429);
  }
  const { data: live } = await admin
    .from("form_versions")
    .select("id, forms!inner(deleted_at)")
    .eq("form_id", formId)
    .eq("status", "published")
    .is("forms.deleted_at", null)
    .maybeSingle();
  if (!live) return apiError("not_found", "Form not found.", 404);

  return NextResponse.json(
    { counts: await limitCounts(admin, formId) },
    // Shared caches keep it 5 seconds; a browser asks again each time, so
    // an old copy never replaces the newer counts its page came with.
    { headers: { "Cache-Control": "public, max-age=0, s-maxage=5" } },
  );
}
