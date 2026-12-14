import { z } from "zod";
import type { NextRequest } from "next/server";
import { NextResponse, after } from "next/server";
import { hitRateLimit } from "@/domains/abuse";
import { trackFlywheel } from "@/domains/flywheel/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isLikelyBot } from "@/lib/http/bots";
import { isWorkspaceMemberVisit } from "@/lib/auth/member-visit";
import { VISITOR_COOKIE, VISITOR_ID_PATTERN } from "@/domains/experiments/visitor";
import { apiError, getClientIp, readJsonBody } from "../../responses/shared";

const EventBody = z.object({
  event: z.enum(["badge_view", "endcard_view", "endcard_click", "endcard_dismiss"]),
  formId: z.string().uuid(),
  src: z.enum(["badge", "embed", "endcard", "closed"]),
});

/**
 * What respondents do with Haikuform's badge and card on a live form
 * (growth flywheel v1, part 5), sent by the page as a beacon. Product
 * analytics only (PostHog): ids and the link's name, never answers. The
 * form's own workspace members (testing their form) and bots aren't
 * counted, and bursts are refused, so test traffic doesn't inflate it.
 */
export async function POST(request: NextRequest) {
  const parsed = EventBody.safeParse(await readJsonBody(request, 2048));
  if (!parsed.success) return apiError("invalid_body", "Invalid request.", 400);
  if (isLikelyBot(request.headers.get("user-agent"))) {
    return new NextResponse(null, { status: 204 });
  }
  const admin = createAdminClient();
  const ip = getClientIp(request);
  if (!(await hitRateLimit(admin, `flywheel:${ip}`, 60, 10 * 60 * 1000)).allowed) {
    return apiError("rate_limited", "Too many events.", 429);
  }
  const { data: form } = await admin
    .from("forms")
    .select("workspace_id")
    .eq("id", parsed.data.formId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!form) return new NextResponse(null, { status: 204 });
  if (await isWorkspaceMemberVisit(admin, form.workspace_id)) {
    return new NextResponse(null, { status: 204 });
  }
  const visitor = request.cookies.get(VISITOR_COOKIE)?.value;
  after(() =>
    trackFlywheel(
      parsed.data.event,
      visitor && VISITOR_ID_PATTERN.test(visitor) ? visitor : parsed.data.formId,
      {
        formId: parsed.data.formId,
        src: parsed.data.src,
        // badge_view is sampled 1 in 10 by the page.
        sampleRate: parsed.data.event === "badge_view" ? 10 : 1,
      },
    ),
  );
  return new NextResponse(null, { status: 204 });
}
